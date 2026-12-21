/* Codex Prism — Static Image & Live Video Wallpaper Runtime Module
 * Licensed under GPL-3.0-only
 */
// Adapted for built-in scenes and a multi-image library, 2026-12-14.
  'use strict';

  const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
  const ALLOWED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);
  const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
  const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

  function mountWallpaperEngine({ doc = document, win = window } = {}) {
    let layer = null;
    let mediaEl = null;
    let outgoingEl = null;
    let fadeTimer = 0;
    let dimEl = null;
    let objectUrl = null;
    let spectrumTracks = null, reading = false;
    let stream = null, capped = null;
    let currentKind = 'none';
    let currentFile = '';
    let pauseOnBlur = true, scrolling = false, typing = false;
    let activeEnabled = false;
    let destroyed = false;
    let holdEl = null;
    let lastHoldAt = 0;
    let pendingReveal = false;
    let revealCbId = 0;
    let revealVideo = null;
    let pendingScene = '';
    let pendingSceneToken = 0;

    function cancelReveal() {
      pendingReveal = false;
      if (revealCbId && revealVideo && typeof revealVideo.cancelVideoFrameCallback === 'function') {
        try { revealVideo.cancelVideoFrameCallback(revealCbId); } catch {}
      }
      revealCbId = 0;
      revealVideo = null;
    }

    function dropHold() {
      cancelReveal();
      lastHoldAt = 0;
      holdEl?.remove();
      holdEl = null;
    }

    // macOS Chromium can discard paused or blurred video layers. Paint the
    // hold canvas on demand (initial loadeddata and right before pausing)
    // instead of copying full-res frames continuously during playback.
    function paintHold(video = mediaEl) {
      if (!video || video.tagName !== 'VIDEO' || video.readyState < 2) return false;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return false;
      const scale = Math.min(1, 1920 / Math.max(vw, vh));
      const w = Math.max(2, Math.round(vw * scale));
      const h = Math.max(2, Math.round(vh * scale));
      if (!holdEl || !holdEl.isConnected) {
        holdEl = doc.createElement('canvas');
        holdEl.className = 'cp-wp-media cp-wp-hold';
        holdEl.hidden = true;
        holdEl.setAttribute('aria-hidden', 'true');
        video.after(holdEl);
      }
      if (holdEl.width !== w) holdEl.width = w;
      if (holdEl.height !== h) holdEl.height = h;
      try {
        holdEl.getContext('2d').drawImage(video, 0, 0, w, h);
        lastHoldAt = performance.now();
        return true;
      } catch {
        return false;
      }
    }

    function scheduleReveal(video) {
      cancelReveal();
      if (!holdEl || !video || typeof video.requestVideoFrameCallback !== 'function') {
        if (holdEl) holdEl.hidden = true;
        return;
      }
      pendingReveal = true;
      revealVideo = video;
      revealCbId = video.requestVideoFrameCallback(() => {
        revealCbId = 0;
        revealVideo = null;
        if (destroyed || mediaEl !== video) return;
        pendingReveal = false;
        if (holdEl) holdEl.hidden = true;
      });
    }

    function watchFrames(video) {
      video.addEventListener('loadeddata', () => {
        if (!destroyed && mediaEl === video && !lastHoldAt) paintHold(video);
      }, { once: true });
    }

    // Keep static pictures (or the Spectrum preview) painted on the layer itself
    // so macOS never exposes a solid --cp-bg if a filtered <img> layer is purged on blur.
    function pinStill(src) {
      if (!layer) return;
      if (!src) {
        layer.style.removeProperty('background-image');
        return;
      }
      const safe = String(src).replace(/["\\\n\r\u0000]/g, '');
      layer.style.backgroundImage = `url("${safe}")`;
    }

    const cleanup = [];
    const listen = (t, type, fn, opts) => {
      t.addEventListener(type, fn, opts);
      cleanup.push(() => t.removeEventListener(type, fn, opts));
    };

    function syncReading() {
      const low = reading && config.smartVideo && !doc.hidden && !mediaEl?.paused;
      stream?.rate(low);
      if (!low || stream || mediaEl?.tagName !== 'VIDEO') {
        capped?.dispose(); capped=null;
      } else capped ||= capImportedVideo(mediaEl);
    }

    function hintScene() {
      if (!mediaEl) return;
      mediaEl.__cpTypingBudget = typing && config.adaptiveFps && !config.inputPriority;
      mediaEl.__cpScrollBudget = scrolling && config.adaptiveFps && !config.freezeOnScroll;
    }

    function syncVideoPlayback() {
      hintScene();
      if (mediaEl?.tagName !== 'VIDEO') return;
      const busy = (typing && config.inputPriority) || (scrolling && config.freezeOnScroll);
      const away = pauseOnBlur && (doc.hidden || !doc.hasFocus());
      if (!activeEnabled || busy || away || (config.deepSleep && doc.hidden)) {
        cancelReveal();
        if (!mediaEl.paused) paintHold(mediaEl);
        if (holdEl) {
          holdEl.hidden = false;
        }
        try { mediaEl.pause(); } catch {}
      } else {
        if (!mediaEl.paused) {
          if (holdEl && !holdEl.hidden && !pendingReveal) holdEl.hidden = true;
          return syncReading();
        }
        if (holdEl && !holdEl.hidden) scheduleReveal(mediaEl);
        try {
          Promise.resolve(mediaEl.play()).then(() => {
            if (holdEl && typeof mediaEl?.requestVideoFrameCallback !== 'function') holdEl.hidden = true;
          }).catch(() => { cancelReveal(); });
        } catch { cancelReveal(); }
      }
      syncReading();
    }

    listen(doc, 'visibilitychange', syncVideoPlayback);
    listen(win, 'blur', syncVideoPlayback);
    listen(win, 'focus', syncVideoPlayback);

    function ensureLayer() {
      if (destroyed) return null;
      if (layer && layer.isConnected) return layer;
      layer = doc.getElementById('codex-prism-wallpaper-layer');
      if (!layer) {
        layer = doc.createElement('div');
        layer.id = 'codex-prism-wallpaper-layer';
        layer.setAttribute('aria-hidden', 'true');
        dimEl = doc.createElement('div');
        dimEl.className = 'cp-wp-dim';
        layer.appendChild(dimEl);
        (doc.body || doc.documentElement).prepend(layer);
      } else {
        dimEl = layer.querySelector('.cp-wp-dim');
      }
      return layer;
    }

    function stopStream() {
      capped?.dispose(); capped=null;
      stream?.dispose();
      stream = null;
    }

    function clearOutgoing() {
      clearTimeout(fadeTimer); fadeTimer = 0;
      if (outgoingEl) {
        try { outgoingEl.pause?.(); } catch {}
        outgoingEl.remove();
        outgoingEl = null;
      }
    }

    function removeLayer() {
      stopStream();
      clearOutgoing();
      dropHold();
      if (mediaEl) {
        try { if (typeof mediaEl.pause === 'function') mediaEl.pause(); } catch {}
        mediaEl.remove();
        mediaEl = null;
      }
      if (layer) {
        layer.style.removeProperty('background-image');
        layer.remove();
        layer = null;
      }
      dimEl = null;
    }

    function revokeUrl() {
      stopStream();
      spectrumTracks = null;
      if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch {}
        objectUrl = null;
      }
    }

    function apply(cfg) {
      if (destroyed) return;
      const wp = cfg?.wallpaper || {};
      pauseOnBlur = wp.pauseOnBlur !== false;
      const rootEl = doc.documentElement;

      const blurPx = Math.max(0, Number(wp.blur ?? 0));
      rootEl.style.setProperty('--codex-prism-dim', String((Number(wp.dim ?? 8)) / 100));
      rootEl.style.setProperty('--codex-prism-blur', `${blurPx}px`);
      rootEl.style.setProperty('--codex-prism-panel-alpha', String((Number(wp.panelAlpha ?? 38)) / 100));
      rootEl.style.setProperty('--codex-prism-bubble-alpha', String((Number(wp.bubbleAlpha ?? 50)) / 100));
      rootEl.style.setProperty('--codex-prism-conv-overlay', String((Number(wp.convOverlay ?? 4)) / 100));
      rootEl.style.setProperty('--codex-prism-fit', wp.fit === 'contain' ? 'contain' : 'cover');
      rootEl.style.setProperty('--codex-prism-pos', wp.position || 'center');

      const useScene = Boolean(wp.scene);
      const ready = currentFile === wp.file && objectUrl && currentKind !== 'none';
      const spectrum = !useScene && wp.file === catalogs.spectrum.file;
      const hasVisibleMedia = Boolean(
        mediaEl && mediaEl.isConnected &&
        (mediaEl.tagName === 'VIDEO' ? mediaEl.readyState >= 2 : (mediaEl.complete && mediaEl.naturalWidth > 0))
      );
      const waitingForTransfer = Boolean(!useScene && !ready && wp.file && currentFile !== wp.file);
      const localThumb = !useScene && !spectrum && !ready && wp.file && typeof thumbs === 'object' ? thumbs?.[wp.file] || '' : '';
      const showPoster = !hasVisibleMedia && ((spectrum && !ready && catalogs.videoPreview) || localThumb || '') || '';
      const holdWhileLoading = Boolean(cfg.enabled && wp.enabled && hasVisibleMedia && waitingForTransfer);
      activeEnabled = Boolean(cfg.enabled && wp.enabled && (useScene || ready || showPoster || holdWhileLoading));
      const wantTag = holdWhileLoading ? mediaEl.tagName : (!useScene && ready && currentKind === 'video' ? 'VIDEO' : 'IMG');
      setAttr(rootEl, 'data-codex-prism-wallpaper', activeEnabled ? '1' : '0');
      setAttr(rootEl, 'data-codex-prism-wp-blur', activeEnabled && blurPx > 0 ? '1' : null);
      setAttr(rootEl, 'data-codex-prism-wp-video', activeEnabled && wantTag === 'VIDEO' ? '1' : null);

      if (!activeEnabled) {
        pendingScene = '';
        pendingSceneToken++;
        removeLayer();
        return;
      }

      if (holdWhileLoading) {
        pendingScene = '';
        pendingSceneToken++;
        syncVideoPlayback();
        return;
      }

      const hostLayer = ensureLayer();
      if (!hostLayer) return;
      const key = wp.scene || wp.file;
      const mediaSrc = showPoster || objectUrl;
      const sourceChanged = !mediaEl || mediaEl.tagName !== wantTag ||
        mediaEl.dataset.source !== key || (!useScene && mediaEl.src !== (stream?.url || mediaSrc));

      if (sourceChanged) {
        const cachedScene = useScene && typeof sceneImageCached === 'function' ? sceneImageCached(wp.scene) : '';
        // When switching away from an already-rendered wallpaper, wait for the
        // full-resolution scene before crossfading so the user never sees a blurry 336x189 flash.
        if (useScene && !cachedScene && (hasVisibleMedia || !mediaEl)) {
          // Avoid encoding a throwaway WebP thumbnail during injection.
          // The gradient keeps the native shell legible until the image decodes.
          if (!mediaEl) hostLayer.style.backgroundImage = sceneBackdropGradient(key);
          if (pendingScene !== wp.scene) {
            pendingScene = wp.scene;
            const token = ++pendingSceneToken;
            sceneImageAsync(wp.scene, () => {
              if (destroyed || token !== pendingSceneToken || pendingScene !== wp.scene) return;
              pendingScene = '';
              apply(config);
              colors?.apply(mediaEl);
            }, { skipPreview: true, afterPaint: !mediaEl });
          }
          syncVideoPlayback();
          return;
        }
        pendingScene = '';
        pendingSceneToken++;
        const nextSrc = useScene
          ? (cachedScene || sceneImageAsync(wp.scene, url => {
              if (destroyed || !mediaEl || mediaEl.dataset.source !== key || mediaEl.src === url) return;
              mediaEl.src = url;
              pinStill(url);
              colors?.apply(mediaEl);
            }))
          : stream?.url || mediaSrc;
        const canCrossfade = moving() && !cfg.performanceMode && mediaEl && mediaEl.tagName === 'IMG' && wantTag === 'IMG' && mediaEl.complete && mediaEl.naturalWidth > 0;
        clearOutgoing();
        stopStream();
        dropHold();
        if (canCrossfade) {
          outgoingEl = mediaEl;
          outgoingEl.className = 'cp-wp-outgoing';
          outgoingEl.removeAttribute('data-source');
          mediaEl = null;
        } else if (mediaEl && mediaEl.tagName !== wantTag) {
          mediaEl.pause?.();
          mediaEl.remove();
          mediaEl = null;
        }
        if (!mediaEl) {
          mediaEl = doc.createElement(wantTag === 'VIDEO' ? 'video' : 'img');
          mediaEl.className = 'cp-wp-media';
          mediaEl.alt = '';
          if (wantTag === 'VIDEO') {
            mediaEl.muted = true;
            mediaEl.loop = true;
            // Playback is controlled by syncVideoPlayback, including while the window is hidden.
            mediaEl.preload = 'auto';
            mediaEl.playsInline = true;
            watchFrames(mediaEl);
          }
          hostLayer.insertBefore(mediaEl, dimEl || null);
        }
        mediaEl.dataset.source = key;
        if (wantTag === 'VIDEO') {
          const videoPoster = spectrum && catalogs.videoPreview ? catalogs.videoPreview
            : (!spectrum && wp.file && typeof thumbs === 'object' ? thumbs?.[wp.file] || '' : '');
          if (videoPoster) mediaEl.poster = videoPoster;
          else mediaEl.removeAttribute('poster');
        }
        if (wantTag === 'VIDEO' && spectrumTracks) {
          stream = spectrumStream(mediaEl, spectrumTracks, () => {
            stopStream();
            mediaEl.src = objectUrl;
            applyAll(false);
          });
        }
        const finalSrc = useScene ? nextSrc : stream?.url || mediaSrc;
        if (canCrossfade) {
          const incoming = mediaEl;
          incoming.style.opacity = '0';
          incoming.style.transition = 'opacity 240ms ease';
          const reveal = () => {
            if (destroyed || incoming !== mediaEl) return;
            requestAnimationFrame(() => {
              if (destroyed || incoming !== mediaEl) return;
              incoming.style.opacity = '';
              pinStill(incoming.currentSrc || incoming.src || finalSrc);
              fadeTimer = setTimeout(() => {
                incoming.style.transition = '';
                clearOutgoing();
              }, 260);
            });
          };
          incoming.src = finalSrc;
          if (incoming.complete && incoming.naturalWidth > 0) reveal();
          else {
            incoming.addEventListener('load', reveal, { once: true });
            incoming.addEventListener('error', clearOutgoing, { once: true });
          }
        } else {
          mediaEl.src = finalSrc;
          pinStill(wantTag === 'IMG' ? (mediaEl.currentSrc || finalSrc) : (spectrum && catalogs.videoPreview ? catalogs.videoPreview : ''));
        }
      } else if (mediaEl) {
        pendingScene = '';
        pendingSceneToken++;
        pinStill(wantTag === 'IMG' ? (mediaEl.currentSrc || mediaEl.src) : (spectrum && catalogs.videoPreview ? catalogs.videoPreview : ''));
      }
      syncVideoPlayback();
    }

    function setMediaBlob(blob, mime, cfg, index, low) {
      if (destroyed) return;
      revokeUrl();
      currentFile = cfg.wallpaper.file;
      if (!blob) {
        currentKind = 'none';
        apply(cfg);
        return;
      }
      const normMime = String(mime || blob.type || '').toLowerCase();
      if (ALLOWED_VIDEO_TYPES.has(normMime)) currentKind = 'video';
      else if (ALLOWED_IMAGE_TYPES.has(normMime)) currentKind = 'image';
      else {
        currentKind = 'none';
        apply(cfg);
        return;
      }
      if (currentFile === catalogs.spectrum.file && index?.[0]) {
        spectrumTracks = [{data:blob, cuts:index[0]}, low && {data:low, cuts:index[1]}];
      }
      objectUrl = URL.createObjectURL(blob);
      apply(cfg);
    }

    function getPreviewUrl(file) {
      return file && file === currentFile ? objectUrl : null;
    }

    function getKind() {
      return currentKind;
    }

    async function validateMediaFile(file) {
      if (!file) throw new Error('No file selected.');
      const mime = String(file.type || '').toLowerCase();
      const isVideo = ALLOWED_VIDEO_TYPES.has(mime);
      const isImage = ALLOWED_IMAGE_TYPES.has(mime);
      if (!isVideo && !isImage) {
        throw new Error('Supported formats: PNG, JPG, WebP, GIF, AVIF, MP4, WebM.');
      }
      const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (file.size <= 0 || file.size > maxBytes) {
        throw new Error(`File size must be under ${Math.round(maxBytes / (1024 * 1024))} MB.`);
      }
      const url = URL.createObjectURL(file);
      const source = doc.createElement(isImage ? 'img' : 'video');
      function waitForVideo(event, start) {
        let timer;
        return new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Video timed out')), 10000);
          source[event] = resolve;
          source.onerror = () => reject(new Error('Video decode failed.'));
          start();
        }).finally(() => {
          clearTimeout(timer);
          source[event] = source.onerror = null;
        });
      }
      try {
        if (isImage) {
          source.src = url;
          await source.decode();
          if (!source.naturalWidth || source.naturalWidth * source.naturalHeight > 60_000_000) {
            throw new Error('Image exceeds 60 MP.');
          }
        } else {
          source.muted = true;
          source.preload = 'auto';
          await waitForVideo('onloadeddata', () => { source.src = url; });
        }
        const cv = doc.createElement('canvas');
        cv.width = 192;
        cv.height = 108;
        const width = source.naturalWidth || source.videoWidth;
        const height = source.naturalHeight || source.videoHeight;
        const scale = Math.max(cv.width / width, cv.height / height);
        const ctx = cv.getContext('2d');
        const draw = () => ctx.drawImage(source, (192-width*scale)/2, (108-height*scale)/2, width*scale, height*scale);
        draw();
        // Chromium may report loadeddata before drawImage can see a decoded frame
        // (or a video may fade in from black). Retry once at the midpoint without playback.
        if (isVideo && source.seekable?.length && Number.isFinite(source.duration) && source.duration > 0 &&
            !ctx.getImageData(0, 0, cv.width, cv.height).data.some((v, i) => i % 4 !== 3 && v > 12)) {
          await waitForVideo('onseeked', () => { source.currentTime = source.duration / 2; });
          ctx.clearRect(0, 0, cv.width, cv.height);
          draw();
        }
        const thumb = cv.toDataURL('image/jpeg', .65).split(',')[1];
        return { mime, kind: isVideo ? 'video' : 'image', thumb };
      } finally {
        source.removeAttribute('src');
        URL.revokeObjectURL(url);
      }
    }

    function arrayBufferToBase64(buf) {
      const bytes = new Uint8Array(buf);
      const chunk = 0x8000;
      const parts = [];
      for (let i = 0; i < bytes.length; i += chunk) {
        parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
      }
      return btoa(parts.join(''));
    }

    async function uploadMediaFile(file, sendHost) {
      const { mime, kind, thumb } = await validateMediaFile(file);
      const ab = await file.arrayBuffer();
      const b64 = arrayBufferToBase64(ab);
      const chunkSize = 200_000;
      const totalChunks = Math.ceil(b64.length / chunkSize);
      const uploadId = `wp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      if (!sendHost({
        type: 'wallpaperStart',
        thumb,
        id: uploadId,
        name: String(file.name || `wallpaper.${kind === 'video' ? 'mp4' : 'png'}`).slice(0, 128),
        mime,
        totalChunks,
      })) throw new Error('offline');
      for (let i = 0; i < totalChunks; i++) {
        sendHost({
          type: 'wallpaperChunk',
          id: uploadId,
          index: i,
          data: b64.slice(i * chunkSize, (i + 1) * chunkSize),
        });
      }
      sendHost({ type: 'wallpaperCommit', id: uploadId });
      return { mime, kind };
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      pendingScene = '';
      pendingSceneToken++;
      for (const fn of cleanup.splice(0)) {
        try { fn(); } catch {}
      }
      removeLayer();
      clearSceneCache();
      revokeUrl();
      const rootEl = doc.documentElement;
      rootEl.removeAttribute('data-codex-prism-wallpaper');
      rootEl.removeAttribute('data-codex-prism-wp-blur');
      rootEl.removeAttribute('data-codex-prism-wp-video');
      for (const prop of Array.from(rootEl.style)) {
        if (prop.startsWith('--codex-prism-')) rootEl.style.removeProperty(prop);
      }
    }

    return {
      apply,
      setMediaBlob,
      reading(value) { reading=value; syncReading(); },
      typing(value) {
        typing = value;
        if (disposed || !mediaEl) return;
        // Do not call play/pause on a running wallpaper for an input hint.
        if (config.inputPriority) syncVideoPlayback();
        else hintScene();
      },
      scrolling(value) {
        scrolling = value;
        if (disposed) return;
        if (config.freezeOnScroll) syncVideoPlayback();
        else hintScene();
      },
      get media(){return activeEnabled ? mediaEl : null;},
      getPreviewUrl,
      getKind,
      uploadMediaFile,
      destroy,
    };
  }
