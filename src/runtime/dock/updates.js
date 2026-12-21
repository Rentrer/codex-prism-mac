/* Codex Prism Dock · GPL-3.0-only · 2026-12-14
 * Only trusted paths go into SVG. Filenames and labels are always text nodes. */
function supportCard(ui) {
  const repo = 'https://github.com/Rentrer/codex-prism-mac';
  const codexUpstream = 'https://github.com/XiGuaOhh/codex-prism';
  const prismUpstream = 'https://github.com/RMvdesi/obsidian-prism';
  const star = el('a','chip project-star',icon('star',15),'GitHub Star');
  Object.assign(star, { href:repo, target:'_blank', rel:'noopener noreferrer', title:repo });
  star.dataset.focus='project-star';
  const codexLink = el('a','chip project-star',icon('star',15),text('致谢 Codex Prism','Codex Prism'));
  Object.assign(codexLink, { href:codexUpstream, target:'_blank', rel:'noopener noreferrer', title:codexUpstream });
  const prismLink = el('a','chip project-star',icon('star',15),text('致谢 Obsidian Prism','Obsidian Prism'));
  Object.assign(prismLink, { href:prismUpstream, target:'_blank', rel:'noopener noreferrer', title:prismUpstream });
  const copy = action('copy',text('复制仓库链接','Copy repository link'),async()=>{
    try {
      await navigator.clipboard.writeText(repo);
      ui.toast(text('已复制仓库链接','Repository link copied'));
    } catch {
      address.hidden=false;
    }
  });
  const address = el('code','source',repo);
  address.hidden=true;
  const actions = el('div','project-actions',star,codexLink,prismLink);
  const group = card(heading(text('支持与致谢','Support & credits'),copy),actions,address);
  return group;
}

function formatByteSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  if (n >= 1024) return Math.round(n / 1024) + ' KB';
  return n + ' B';
}

function formatTransferRate(bps) {
  const n = Number(bps) || 0;
  if (n <= 0) return '';
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB/s';
  if (n >= 1024) return Math.round(n / 1024) + ' KB/s';
  return Math.round(n) + ' B/s';
}

function formatEtaDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const s = Math.ceil(seconds);
  if (s < 60) return text('剩余约 ' + s + ' 秒', '~' + s + 's left');
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0
    ? text('剩余约 ' + m + ' 分 ' + rem + ' 秒', '~' + m + 'm ' + rem + 's left')
    : text('剩余约 ' + m + ' 分钟', '~' + m + 'm left');
}

function formatLastCheckedLabel(ts) {
  const ms = Number(ts) || 0;
  if (!ms || ms <= 0) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return text('上次检查：刚刚', 'Last checked: just now');
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return text('上次检查：' + mins + ' 分钟前', 'Last checked: ' + mins + 'm ago');
  }
  if (diffSec < 86400) {
    const hrs = Math.floor(diffSec / 3600);
    return text('上次检查：' + hrs + ' 小时前', 'Last checked: ' + hrs + 'h ago');
  }
  try {
    const d = new Date(ms);
    const pad = (v) => String(v).padStart(2, '0');
    const stamp = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    return text('上次检查：' + stamp, 'Last checked: ' + stamp);
  } catch {
    return '';
  }
}

function formatIncompatibleHints(error) {
  const hints = [];
  const issues = Array.isArray(error?.issues) ? error.issues : [];
  for (const item of issues) {
    const req = String(item?.requirement || '');
    const need = String(item?.required || '');
    const have = String(item?.actual || '');
    if (req === 'minimumNode') {
      hints.push(text(
        'Node.js 版本过低（需要 >= ' + need + '，当前 ' + have + '），可先升级 Node.js（如 brew upgrade node）后再试。',
        'Node.js is too old (need >= ' + need + ', have ' + have + '). Upgrade Node.js first.'
      ));
    } else if (req === 'minimumMacOS') {
      hints.push(text(
        'macOS 版本过低（需要 >= ' + need + '，当前 ' + have + '），请在系统设置升级 macOS 后再试。',
        'macOS is too old (need >= ' + need + ', have ' + have + '). Upgrade macOS first.'
      ));
    } else if (req === 'minimumCodex') {
      hints.push(text(
        '官方 Codex 桌面版过旧（需要 >= ' + need + '，当前 ' + have + '），请先更新 Codex 应用后再升级 Prism。',
        'Official Codex app is too old (need >= ' + need + ', have ' + have + '). Update Codex first.'
      ));
    } else if (req === 'configSchema' || req === 'runtimeProtocol') {
      hints.push(text(
        '新版包含跨代配置或协议变更，请前往发布页手动下载最新完整包覆盖安装。',
        'This release requires a schema/protocol upgrade. Download the full package from the releases page.'
      ));
    }
  }
  if (!hints.length && error?.detail) {
    const raw = String(error.detail);
    if (/minimumNode/i.test(raw)) {
      hints.push(text('请先升级 Node.js 后再重试更新。', 'Please upgrade Node.js before updating.'));
    } else if (/minimumMacOS/i.test(raw)) {
      hints.push(text('请先升级 macOS 系统版本后再重试更新。', 'Please upgrade macOS before updating.'));
    } else if (/minimumCodex/i.test(raw)) {
      hints.push(text('请先将官方 Codex 桌面应用升级到最新版本后再重试。', 'Please update the official Codex app first.'));
    }
  }
  return hints;
}

function buildDiagnosticsSnapshot(state, logsText) {
  const lines = [
    'Codex Prism Update Diagnostics',
    'version: v' + (state?.current || UI_VERSION),
    'available: ' + (state?.available ? 'v' + state.available : 'none'),
    'installKind: ' + (state?.installKind || 'unknown'),
    'lifecycle/phase: ' + (state?.lifecycle || 'idle') + ' / ' + (state?.phase || 'idle'),
    'sourceId: ' + (state?.sourceId || 'none'),
    'platform: ' + String(navigator?.platform || 'macOS'),
  ];
  if (state?.lastCheckedAt) {
    try { lines.push('lastCheckedAt: ' + new Date(state.lastCheckedAt).toISOString()); } catch {}
  }
  if (state?.error) {
    lines.push('error.code: ' + (state.error.code || 'unknown'));
    if (state.error.detail) lines.push('error.detail: ' + String(state.error.detail).slice(0, 300));
  }
  if (typeof logsText === 'string' && logsText.trim()) {
    const tail = logsText.trim().split(/\r?\n/).slice(-12).join('\n');
    lines.push('', '--- recent daemon.log ---', tail);
  }
  return lines.join('\n');
}

function buildPrefilledIssueUrl(state) {
  const base = 'https://github.com/Rentrer/codex-prism-mac/issues/new';
  const phase = state?.phase || state?.error?.code || 'update';
  const ver = state?.current || UI_VERSION;
  const title = '[Update] ' + phase + ' on v' + ver;
  const body = [
    '### Environment',
    '- Prism version: `v' + ver + '`',
    '- Target version: `' + (state?.available ? 'v' + state.available : 'N/A') + '`',
    '- Install kind: `' + (state?.installKind || 'unknown') + '`',
    '- Phase / Error: `' + phase + '`',
    state?.error?.detail ? '- Detail: `' + String(state.error.detail).slice(0, 240) + '`' : '',
    '',
    '### Steps to reproduce / Notes',
    '',
  ].filter(Boolean).join('\n');
  return base + '?title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
}

function makeCopyDiagnosticsButton(ui, state, cls = 'chip') {
  return button(cls, text('复制诊断信息', 'Copy diagnostics'), async () => {
    const report = buildDiagnosticsSnapshot(state, ui.updateLogs);
    try {
      await navigator.clipboard.writeText(report);
      ui.toast(text('已复制更新诊断信息', 'Update diagnostics copied'));
    } catch {
      ui.toast(text('复制失败，请手动查看日志', 'Copy failed'));
    }
  });
}

function pickLocalizedNotes(releaseNotes) {
  if (!releaseNotes || typeof releaseNotes !== 'object') return '';
  const zh = releaseNotes['zh-CN'] || '';
  const en = releaseNotes.en || '';
  return text(zh || en, en || zh);
}

function stripNoisyNoteLines(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const kept = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^-{3,}$/.test(t)) continue;
    if (/^\*\*\[(?:下载|Download)[^\]]*\]\(https?:\/\/[^)]+\)\*\*/i.test(t)) continue;
    if (/^\[(?:中文指南|English guide|SHA-256|签名清单|完整安装包)[^\]]*\]\(https?:\/\/[^)]+\)(?:\s*[·|]\s*\[[^\]]+\]\([^)]+\))+$/i.test(t)) continue;
    kept.push(line);
  }
  return kept.join('\n').trim();
}

function appendInlineMarkdown(parent, raw) {
  const src = String(raw || '');
  const tokenRe = /(\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^)\s]+)\))/g;
  let last = 0;
  let match;
  while ((match = tokenRe.exec(src)) !== null) {
    if (match.index > last) {
      parent.append(src.slice(last, match.index));
    }
    if (match[2] !== undefined) {
      parent.append(el('strong', 'um-bold', match[2]));
    } else if (match[3] !== undefined) {
      parent.append(el('code', 'um-code', match[3]));
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const link = el('a', 'um-inline-link', match[4]);
      link.href = match[5];
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      parent.append(link);
    }
    last = tokenRe.lastIndex;
  }
  if (last < src.length) parent.append(src.slice(last));
}

function renderMarkdownBlocks(rawText) {
  const cleaned = stripNoisyNoteLines(rawText);
  const frag = el('div', 'um-md');
  if (!cleaned) return frag;
  const lines = cleaned.split(/\r?\n/);
  let listEl = null;
  let quoteLines = [];

  const flushList = () => {
    if (listEl) {
      frag.append(listEl);
      listEl = null;
    }
  };
  const flushQuote = () => {
    if (!quoteLines.length) return;
    const box = el('div', 'um-callout');
    appendInlineMarkdown(box, quoteLines.join(' '));
    frag.append(box);
    quoteLines = [];
  };

  for (const rawLine of lines) {
    const t = rawLine.trim();
    if (!t) {
      flushList();
      flushQuote();
      continue;
    }
    if (t.startsWith('>')) {
      flushList();
      quoteLines.push(t.replace(/^>\s*/, ''));
      continue;
    }
    flushQuote();
    const headingMatch = t.match(/^#{2,4}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      const h = el('h4', 'um-heading');
      appendInlineMarkdown(h, headingMatch[1]);
      frag.append(h);
      continue;
    }
    const bulletMatch = t.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      if (!listEl) listEl = el('ul', 'um-list');
      const li = el('li', 'um-item');
      appendInlineMarkdown(li, bulletMatch[1]);
      listEl.append(li);
      continue;
    }
    flushList();
    const p = el('p', 'um-para');
    appendInlineMarkdown(p, t);
    frag.append(p);
  }
  flushList();
  flushQuote();
  return frag;
}

function collectReleaseEntries(state) {
  const list = Array.isArray(state.changelog) && state.changelog.length
    ? state.changelog
    : (state.releaseNotes && (state.available || state.published)
      ? [{
          version: state.available || state.published,
          date: typeof state.publishedAt === 'string' ? state.publishedAt.slice(0, 10) : '',
          notes: state.releaseNotes,
        }]
      : []);
  return list
    .map(item => ({
      version: item?.version || '',
      date: item?.date || '',
      text: pickLocalizedNotes(item?.notes || item?.releaseNotes),
    }))
    .filter(item => item.version && item.text);
}

function updateMessages(state) {
  const {
    current = UI_VERSION,
    available,
    published,
    installKind = 'archive',
    hasVerifiedAsset = false,
    bytes = 0,
    totalBytes = 0,
    speedBps = 0,
    etaSeconds = null,
    staged = null,
    skippedVersion = '',
  } = state;
  const speedStr = formatTransferRate(speedBps);
  const etaStr = formatEtaDuration(etaSeconds);
  const dlTail = (speedStr ? ' · ' + speedStr : '') + (etaStr ? ' · ' + etaStr : '');
  const isGitOrBrew = installKind === 'homebrew' || installKind === 'git';
  const isVerifiedZip = installKind === 'archive' && Boolean(hasVerifiedAsset);
  const viaLabel = installKind === 'homebrew'
    ? text('Homebrew 自动升级并热重启', 'Homebrew upgrade + auto reload')
    : installKind === 'git'
      ? text('Git 拉取并热重启', 'Git pull + auto reload')
      : text('签名安装包在线热更新', 'Signed online hot-reload');

  return {
    idle: skippedVersion
      ? [
          '已跳过 v' + skippedVersion + '（后台将静默忽略，手动检查可随时重新查看）。',
          'Skipped v' + skippedVersion + ' (background checks stay quiet; manual checks still show it).',
        ]
      : [
          '空闲时自动检查版本信息（不自动下载或安装），也可随时手动检查。',
          'Checks release metadata when idle (never auto-downloads or installs), or check manually anytime.',
        ],
    checking: ['正在检查正式版更新清单…', 'Checking for signed release updates…'],
    current: published && published !== current
      ? [
          '本机版本（v' + current + '）高于正式版 v' + published + '，无需更新。',
          'Your local build (v' + current + ') is newer than release v' + published + '.',
        ]
      : ['当前已是最新版本。', 'You are up to date.'],
    available: isGitOrBrew
      ? [
          '发现新版本 v' + available + '（' + viaLabel + '），设置与壁纸将完整保留。',
          'v' + available + ' is available (' + viaLabel + '). Settings and wallpapers stay intact.',
        ]
      : isVerifiedZip
        ? [
            '发现新版本 v' + available + '，支持一键在线下载校验并热更新，Codex 不会退出。',
            'v' + available + ' is available. One-click verified online hot-reload without quitting Codex.',
          ]
        : [
            '发现新版本 v' + available + '。下载新版解压后运行 Codex-Prism-Manager.command [1] 即可原地升级。',
            'v' + available + ' is available. Download the archive and run Codex-Prism-Manager.command [1] to upgrade in place.',
          ],
    downloading: [
      '正在下载 v' + (available || '') + '（' + formatByteSize(bytes) + (totalBytes ? ' / ' + formatByteSize(totalBytes) : '') + dlTail + '）…',
      'Downloading v' + (available || '') + ' (' + formatByteSize(bytes) + (totalBytes ? ' / ' + formatByteSize(totalBytes) : '') + dlTail + ')…',
    ],
    paused: [
      '下载已暂停（已保存 ' + formatByteSize(bytes) + (totalBytes ? ' / ' + formatByteSize(totalBytes) : '') + '），可随时断点续传。',
      'Download paused (' + formatByteSize(bytes) + (totalBytes ? ' / ' + formatByteSize(totalBytes) : '') + '). Resume anytime.',
    ],
    downloaded: ['下载完成，正在准备完整性校验…', 'Download complete. Preparing integrity verification…'],
    verifying: ['正在校验签名、哈希与界面代码…', 'Verifying signature, checksum, and UI bundle…'],
    ready: staged
      ? [
          'v' + (available || staged.version || '') + ' 已校验就绪。应用时只会重新加载 Prism，Codex 不会退出。',
          'v' + (available || staged.version || '') + ' is verified and ready. Only Prism reloads; Codex will not quit.',
        ]
      : ['新版后台已就绪。', 'The new daemon is ready.'],
    'waiting-for-idle': [
      '检测到有任务正在运行。建议任务完成后应用更新。应用时只会重新加载 Prism，Codex 不会退出。',
      'An active Codex task or text input was detected. Update will apply automatically once idle; Codex will not quit.',
    ],
    applying: [
      '正在应用 v' + (available || '') + ' 并切换版本（Codex 不会退出）…',
      'Applying v' + (available || '') + ' and reloading Prism without restarting Codex…',
    ],
    updating: [
      '正在升级到 v' + (available || '') + '，请稍候（完成后将自动热重启，无需重开 Codex）…',
      'Upgrading to v' + (available || '') + '… Daemon will auto-reload without restarting Codex.',
    ],
    restarting: [
      '版本校验通过，正在等待新版后台接管…',
      'Version verified. Waiting for the new daemon…',
    ],
    'health-check': [
      '正在检查新版后台、窗口挂载与 Dock 通信健康状态…',
      'Running post-update health checks across daemon and windows…',
    ],
    succeeded: [
      '已更新到 v' + current + '，当前已是最新版本，Codex 未退出。',
      'Updated to v' + current + '. You are on the latest version without restarting Codex.',
    ],
    'rolled-back': [
      '新版无法正常启动。已恢复到上一个可用版本。',
      'The new version could not start cleanly. Restored the previous working version.',
    ],
    manual: [
      '当前为独立压缩包安装，请打开发布页下载新版，解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装。',
      'Archive installation detected. Download the latest release and run Codex-Prism-Manager.command [1] to upgrade in place.',
    ],
    dirty: [
      '检测到 Git 工作区有未提交修改。Prism 没有改动你的文件。',
      'Uncommitted changes detected in the Git worktree. Prism left your files untouched.',
    ],
    signature: [
      '更新包校验失败。文件已删除，当前版本没有变化。',
      'Update signature verification failed. The file was deleted and your current version is unchanged.',
    ],
    checksum: [
      '更新包校验失败。文件已删除，当前版本没有变化。',
      'Update checksum mismatch. The downloaded file was deleted and your current version is unchanged.',
    ],
    manifest: [
      '更新包校验失败。文件已删除，当前版本没有变化。',
      'Release manifest verification failed. Your current version is unchanged.',
    ],
    extract: [
      '更新包安全解压校验未通过，当前版本没有变化。',
      'Archive safety extraction check failed. Your current version is unchanged.',
    ],
    unpublished: ['暂未找到正式发布的版本。', 'No published release found yet.'],
    incompatible: ['当前环境不满足新版最低要求（Node.js / macOS / 协议版本），请查看发布页说明。', 'This environment does not meet the minimum requirements for this release. Check the release page.'],
    network: ['暂时无法连接更新服务器。当前版本仍可使用。', 'Unable to reach the update server right now. Your current version remains usable.'],
    timeout: ['暂时无法连接更新服务器。当前版本仍可使用。', 'Connection to the update server timed out. Your current version remains usable.'],
    denied: ['暂时无法连接更新服务器。当前版本仍可使用。', 'Access to the update server was denied. Your current version remains usable.'],
    rate: ['暂时无法连接更新服务器。当前版本仍可使用。', 'Update server rate limit reached. Your current version remains usable.'],
    expired: ['版本信息已过期，请重新检查更新。', 'The update check expired. Please check again.'],
    'disk-space': ['磁盘可用空间不足，无法下载或解压更新包。清理空间后请重试。', 'Not enough free disk space to download or extract the update. Free some space and retry.'],
    rollback: ['未能完成回滚，请查看日志或手动恢复。', 'Automatic rollback could not complete. Inspect logs for details.'],
    failed: [
      '无法确认升级完成，请核对本地版本和后台状态后重试。',
      'Auto-upgrade did not finish. Inspect logs, run the upgrade command, or open the releases page.',
    ],
    offline: ['守护进程未响应，请检查 Prism 是否正在运行。', 'No response from the Prism daemon.'],
  };
}

function makeUpdateLink(label, href, cls = 'chip link-chip') {
  const link = el('a', cls, label);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function updateCard(ui) {
  const state = ui.update || {};
  const {
    phase = 'idle',
    current = UI_VERSION,
    available,
    installKind = 'archive',
    hasVerifiedAsset = false,
    releaseUrl = 'https://github.com/Rentrer/codex-prism-mac/releases',
    upgradeCommand = '',
    repoRoot = '',
    progress = 0,
    previous = null,
    canRollback = false,
    staged = null,
    skippedVersion = '',
    lastCheckedAt = 0,
    error = null,
  } = state;

  const issuesUrl = buildPrefilledIssueUrl(state);
  const busy = ['checking', 'downloading', 'verifying', 'applying', 'updating', 'restarting', 'health-check'].includes(phase);
  const isGitOrBrew = installKind === 'homebrew' || installKind === 'git';
  const isVerifiedZip = installKind === 'archive' && Boolean(hasVerifiedAsset);
  const messages = updateMessages(state);
  const entries = collectReleaseEntries(state);

  const detail = note(text(...(messages[phase] || messages.idle)));
  detail.setAttribute('role', 'status');

  const autoCheckLabel = text('自动检查更新', 'Auto-check updates');
  const autoCheckRow = line(
    autoCheckLabel,
    toggle(
      autoCheckLabel,
      config.autoCheckUpdates !== false,
      v => patchConfig({ autoCheckUpdates: v }),
      text('仅在 Codex 空闲时检查版本清单，不自动下载和安装。', 'Checks release metadata when Codex is idle; never downloads or installs automatically.')
    )
  );

  const check = button(
    'chip',
    text('检查更新', 'Check for updates'),
    (ev) => ui.requestUpdate(ev, 'check'),
    icon('reload', 14),
    text('检查更新', 'Check for updates')
  );
  check.disabled = busy;
  const actions = el('div', 'wrap update-actions', check);

  if (phase === 'available' && available) {
    if (isGitOrBrew) {
      const label = text('一键升级到 v' + available, 'Upgrade to v' + available);
      const cmdPreview = installKind === 'git' ? text('Git 快进到发布标签', 'Git fast-forward to the release tag') : upgradeCommand;
      const question = text(
        '确认将前后端统一升级到 v' + available + '？（将执行 ' + cmdPreview + ' 并自动热重启后台，壁纸与配置完整保留，无需重开 Codex）',
        'Upgrade both daemon and UI to v' + available + '? Runs ' + cmdPreview + ' and reloads automatically without restarting Codex.'
      );
      actions.append(button('chip primary', label, (ev) => {
        if (ev.isTrusted) ui.ask(question, label, (event) => ui.requestUpdate(event, 'upgrade', available, current));
      }));
      if (entries.length && ui.openUpdateModal) {
        actions.append(button('chip', text('查看更新内容', 'Release notes'), () => ui.openUpdateModal()));
      }
    } else if (isVerifiedZip) {
      if (ui.openUpdateModal) {
        actions.append(button('chip', text('查看更新', 'View update'), () => ui.openUpdateModal()));
      }
      actions.append(button(
        'chip primary',
        text('立即更新到 v' + available, 'Update to v' + available),
        (ev) => ui.requestUpdate(ev, 'apply', available, current)
      ));
    } else if (entries.length && ui.openUpdateModal) {
      actions.append(button('chip primary', text('查看更新', 'View update'), () => ui.openUpdateModal()));
    }
  } else if (phase === 'downloading') {
    if (ui.openUpdateModal) actions.append(button('chip', text('查看进度', 'Show window'), () => ui.openUpdateModal()));
    actions.append(
      button('chip', text('暂停下载', 'Pause'), (ev) => ui.requestUpdate(ev, 'pause', available, current)),
      button('chip', text('取消', 'Cancel'), (ev) => ui.requestUpdate(ev, 'cancelDownload', available, current))
    );
  } else if (phase === 'paused') {
    actions.append(
      button('chip primary', text('继续更新', 'Resume update'), (ev) => ui.requestUpdate(ev, 'apply', available, current)),
      button('chip', text('取消', 'Cancel'), (ev) => ui.requestUpdate(ev, 'cancelDownload', available, current))
    );
  } else if (phase === 'ready' && staged && available) {
    if (ui.openUpdateModal) actions.append(button('chip', text('查看更新', 'View update'), () => ui.openUpdateModal()));
    actions.append(button('chip primary', text('立即应用 v' + available, 'Apply v' + available), (ev) => ui.requestUpdate(ev, 'apply', available, current)));
  } else if (phase === 'waiting-for-idle') {
    actions.append(
      button('chip primary', text('仍然立即应用', 'Apply now anyway'), (ev) => ui.requestUpdate(ev, 'confirmBusy', available, current, { confirmBusy: true })),
      button('chip', text('取消', 'Cancel'), (ev) => ui.requestUpdate(ev, 'cancelWait', available, current))
    );
  }

  if (skippedVersion && phase === 'idle' && !busy) {
    actions.append(button(
      'chip',
      text('取消跳过 v' + skippedVersion, 'Unskip v' + skippedVersion),
      (ev) => ui.requestUpdate(ev, 'unskip', skippedVersion, current)
    ));
  }

  // Categorized failure recovery actions
  if (['network', 'timeout', 'rate', 'denied'].includes(phase)) {
    actions.append(
      button('chip primary', text('重试', 'Retry'), (ev) => ui.requestUpdate(ev, 'check')),
      makeUpdateLink(text('打开发布页', 'Release page'), releaseUrl),
      button('chip', text('稍后', 'Later'), (ev) => ui.requestUpdate(ev, 'dismiss'))
    );
  } else if (phase === 'dirty') {
    if (repoRoot) {
      actions.append(button('chip', text('查看仓库', 'Copy repo path'), async () => {
        try {
          await navigator.clipboard.writeText(repoRoot);
          ui.toast(text('已复制仓库路径', 'Repository path copied'));
        } catch {
          ui.toast(repoRoot);
        }
      }));
    }
    const statusCmd = 'git status --short';
    actions.append(
      button('chip', text('复制检查命令', 'Copy status command'), async () => {
        try {
          await navigator.clipboard.writeText(statusCmd);
          ui.toast(text('已复制检查命令：git status --short', 'Copied: git status --short'));
        } catch {
          ui.toast(statusCmd);
        }
      }),
      button('chip', text('取消', 'Cancel'), (ev) => ui.requestUpdate(ev, 'dismiss'))
    );
  } else if (phase === 'rolled-back') {
    actions.append(
      button('chip', text('查看日志', 'View logs'), (ev) => ui.requestUpdate(ev, 'readLogs')),
      makeCopyDiagnosticsButton(ui, state),
      makeUpdateLink(text('打开问题反馈', 'Report issue'), issuesUrl),
      button('chip primary', text('知道了', 'Got it'), (ev) => ui.requestUpdate(ev, 'dismiss'))
    );
  } else if (['signature', 'checksum', 'manifest'].includes(phase)) {
    actions.append(
      button('chip primary', text('重新下载', 'Redownload'), (ev) => ui.requestUpdate(ev, hasVerifiedAsset ? 'redownload' : 'check', available, current)),
      makeUpdateLink(text('打开发布页', 'Release page'), releaseUrl)
    );
  } else if (phase === 'disk-space') {
    actions.append(
      button('chip primary', text('重试', 'Retry'), (ev) => ui.requestUpdate(ev, hasVerifiedAsset ? 'apply' : 'check', available, current)),
      button('chip', text('知道了', 'Dismiss'), (ev) => ui.requestUpdate(ev, 'dismiss'))
    );
  } else if (phase === 'failed' || phase === 'rollback' || phase === 'extract') {
    actions.append(
      button('chip', text('查看日志', 'View logs'), (ev) => ui.requestUpdate(ev, 'readLogs')),
      makeCopyDiagnosticsButton(ui, state)
    );
    if (upgradeCommand) {
      actions.append(button('chip', text('复制升级命令', 'Copy upgrade command'), async () => {
        try {
          await navigator.clipboard.writeText(upgradeCommand);
          ui.toast(text('已复制升级命令，可在终端粘贴运行', 'Upgrade command copied'));
        } catch {
          ui.toast(upgradeCommand);
        }
      }));
    }
    actions.append(makeUpdateLink(text('打开发布页', 'Release page'), releaseUrl));
  } else if (releaseUrl && ['manual', 'incompatible'].includes(phase)) {
    actions.append(makeUpdateLink(text('打开发布页', 'Release notes'), releaseUrl));
  }

  if (canRollback && previous?.version && previous.version !== current && !busy && !['rolled-back', 'waiting-for-idle'].includes(phase)) {
    const rbLabel = text('恢复上一版 v' + previous.version, 'Restore v' + previous.version);
    const rbQuestion = text(
      '确认恢复到上一个可用版本 v' + previous.version + '？（设置与壁纸不受影响，Codex 不会退出）',
      'Restore previous working version v' + previous.version + '? Settings and wallpapers remain intact and Codex will not quit.'
    );
    actions.append(button('chip', rbLabel, (ev) => {
      if (ev.isTrusted) ui.ask(rbQuestion, rbLabel, (event) => ui.requestUpdate(event, 'rollback', previous.version, current));
    }));
  }

  const parts = [heading(text('软件更新', 'Software updates'), el('span', 'update-version', el('i'), 'v' + current)), autoCheckRow, detail];

  const lastCheckedText = formatLastCheckedLabel(lastCheckedAt);
  if (lastCheckedText && !busy) {
    parts.push(el('span', 'um-hint-inline', lastCheckedText));
  }

  if (phase === 'incompatible') {
    for (const hint of formatIncompatibleHints(error)) {
      parts.push(note(hint));
    }
  }

  if (error?.detail && ['incompatible', 'extract', 'rollback', 'failed', 'disk-space'].includes(phase)) {
    parts.push(el('code', 'um-err-detail', error.detail));
  }

  if (phase === 'downloading' || phase === 'paused') {
    const fill = el('span', 'update-progress-fill');
    fill.style.width = Math.max(0, Math.min(100, Number(progress) || 0)) + '%';
    const bar = el('div', 'update-progress', fill);
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', String(Math.max(0, Math.min(100, Number(progress) || 0))));
    parts.push(bar);
  }

  parts.push(actions);

  if (typeof ui.updateLogs === 'string' && !ui.isUpdateModalOpen?.()) {
    const logPre = el('pre', 'update-log-box', ui.updateLogs || text('暂无守护进程日志。', 'No daemon logs yet.'));
    const hideLogs = button('chip', text('收起日志', 'Hide logs'), () => ui.clearUpdateLogs());
    parts.push(logPre, el('div', 'wrap', hideLogs));
  }

  const group = card(...parts);
  group.classList.add('update-card');
  group.dataset.phase = phase;
  return group;
}

function updateModalView(ui) {
  const state = ui.update || {};
  const {
    phase = 'idle',
    current = UI_VERSION,
    available,
    installKind = 'archive',
    hasVerifiedAsset = false,
    releaseUrl = 'https://github.com/Rentrer/codex-prism-mac/releases',
    upgradeCommand = '',
    repoRoot = '',
    bytes = 0,
    totalBytes = 0,
    progress = 0,
    speedBps = 0,
    etaSeconds = null,
    lastCheckedAt = 0,
    previous = null,
    canRollback = false,
    staged = null,
    error = null,
  } = state;

  const issuesUrl = buildPrefilledIssueUrl(state);
  const isGitOrBrew = installKind === 'homebrew' || installKind === 'git';
  const isVerifiedZip = installKind === 'archive' && Boolean(hasVerifiedAsset);
  const messages = updateMessages(state);
  const entries = collectReleaseEntries(state);
  const targetVer = available || staged?.version || entries[0]?.version || '';

  const titles = {
    idle: ['软件更新', 'Software updates'],
    checking: ['正在检查更新…', 'Checking for updates…'],
    current: ['当前已是最新版本', 'You are up to date'],
    available: ['发现新版本 Codex Prism', 'A new version of Codex Prism is available'],
    ready: ['更新已就绪', 'Update verified and ready'],
    downloading: ['正在下载更新…', 'Downloading update…'],
    paused: ['更新下载已暂停', 'Download paused'],
    downloaded: ['正在校验更新包…', 'Verifying update package…'],
    verifying: ['正在校验签名与界面代码…', 'Verifying signature and bundle…'],
    applying: ['正在热更新 Codex Prism…', 'Hot-reloading Codex Prism…'],
    updating: ['正在升级 Codex Prism…', 'Upgrading Codex Prism…'],
    restarting: ['正在等待新版后台接管…', 'Waiting for new daemon…'],
    'health-check': ['正在检查运行健康状态…', 'Running health checks…'],
    'waiting-for-idle': ['检测到 Codex 正在执行任务', 'Codex task in progress'],
    succeeded: ['Codex Prism 已更新至最新版', 'Codex Prism is up to date'],
    'rolled-back': ['已恢复到上一个可用版本', 'Restored previous version'],
    manual: ['需要手动下载安装', 'Manual download required'],
    dirty: ['检测到 Git 工作区有未提交修改', 'Uncommitted Git changes'],
    network: ['暂时无法连接更新服务器', 'Unable to reach update server'],
    timeout: ['连接更新服务器超时', 'Update connection timed out'],
    denied: ['更新服务器拒绝访问', 'Update server access denied'],
    rate: ['更新请求暂时受限', 'Update server rate limited'],
    unpublished: ['暂未找到正式发布版本', 'No published release found'],
    incompatible: ['当前环境不满足新版要求', 'Environment requirements not met'],
    expired: ['更新检查信息已过期', 'Update offer expired'],
    'disk-space': ['磁盘可用空间不足', 'Insufficient disk space'],
    extract: ['更新包安全解压校验未通过', 'Archive safety check failed'],
    checksum: ['更新包完整性校验未通过', 'Integrity check failed'],
    signature: ['更新包签名校验未通过', 'Signature verification failed'],
    manifest: ['更新清单校验未通过', 'Manifest verification failed'],
    rollback: ['自动回滚未能完成', 'Rollback could not complete'],
    offline: ['守护进程未响应', 'Prism daemon is offline'],
    failed: ['更新未能完成', 'Update did not complete'],
  };

  const titleText = text(...(titles[phase] || ['软件更新', 'Software updates']));
  const inProgress = ['downloading', 'paused', 'downloaded', 'verifying', 'applying', 'updating', 'restarting', 'health-check'].includes(phase);
  const subtitleText = inProgress && targetVer
    ? text(
        '正在从 v' + current + ' 更新到 v' + targetVer + ' — 应用时只会重新加载 Prism，Codex 不会退出。',
        'Updating from v' + current + ' to v' + targetVer + ' — only Prism reloads; Codex stays open.'
      )
    : ['available', 'ready', 'manual', 'waiting-for-idle'].includes(phase) && targetVer
      ? text(
          'Codex Prism v' + targetVer + ' 现已可用 — 当前版本为 v' + current + '。应用时只会重新加载 Prism，Codex 不会退出。',
          'Codex Prism v' + targetVer + ' is available — you have v' + current + '. Only Prism reloads; Codex stays open.'
        )
      : text(...(messages[phase] || messages.idle));

  const appIcon = el('div', 'um-app-icon', mark());
  const metaPills = el('div', 'um-pills');
  if (targetVer && phase !== 'succeeded') {
    metaPills.append(el('span', 'um-pill is-accent', 'v' + current + ' → v' + targetVer));
  } else {
    metaPills.append(el('span', 'um-pill is-accent', 'v' + current));
  }
  if (entries.length > 1) {
    metaPills.append(el('span', 'um-pill', text('汇总 ' + entries.length + ' 个版本更新', entries.length + ' releases combined')));
  }
  if (totalBytes > 0) {
    metaPills.append(el('span', 'um-pill', formatByteSize(totalBytes)));
  }
  const modalLastChecked = formatLastCheckedLabel(lastCheckedAt);
  if (modalLastChecked) {
    metaPills.append(el('span', 'um-pill', modalLastChecked));
  }

  const closeBtn = action('close', text('关闭', 'Close'), () => ui.closeUpdateModal?.());
  closeBtn.classList.add('um-close');
  const headText = el('div', 'um-head-text', el('h2', 'um-title', titleText), el('p', 'um-subtitle', subtitleText), metaPills);
  const header = el('header', 'um-header', appIcon, headText, closeBtn);

  const body = el('div', 'um-body');

  // Active progress / pipeline indicator
  if (inProgress) {
    const stepIdx = phase === 'downloading' || phase === 'paused' ? 0
      : (phase === 'downloaded' || phase === 'verifying') ? 1
      : (phase === 'applying' || phase === 'updating' || phase === 'restarting') ? 2 : 3;
    const stepNames = [
      text('下载', 'Download'),
      text('验签编译', 'Verify'),
      text('热重载', 'Hot reload'),
      text('健康检查', 'Health check'),
    ];
    const stepsRow = el('div', 'um-steps');
    stepNames.forEach((lbl, i) => {
      const st = el('span', 'um-step' + (i < stepIdx ? ' is-done' : i === stepIdx ? ' is-active' : ''), (i < stepIdx ? '✓ ' : '') + lbl);
      stepsRow.append(st);
    });
    const statusBox = el('div', 'um-status-panel', stepsRow, el('p', 'um-status-note', text(...(messages[phase] || messages.applying))));
    if (phase === 'downloading' || phase === 'paused') {
      const pct = Math.max(0, Math.min(100, Number(progress) || 0));
      const fill = el('span', 'update-progress-fill');
      fill.style.width = pct + '%';
      const bar = el('div', 'update-progress', fill);
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
      bar.setAttribute('aria-valuenow', String(pct));
      const speedLabel = formatTransferRate(speedBps);
      const etaLabel = formatEtaDuration(etaSeconds);
      const rightMeta = [speedLabel, etaLabel, pct + '%'].filter(Boolean).join(' · ');
      const metrics = el('div', 'um-progress-meta',
        el('span', '', formatByteSize(bytes) + (totalBytes ? ' / ' + formatByteSize(totalBytes) : '')),
        el('span', '', rightMeta)
      );
      statusBox.append(bar, metrics);
    }
    body.append(statusBox);
  } else if (phase === 'waiting-for-idle') {
    body.append(el('div', 'um-banner is-warn',
      el('strong', '', text('检测到有任务正在运行或正在输入', 'Active Codex task or typing detected')),
      el('p', '', text('建议等任务完成后自动应用更新，也可点击下方「仍然立即应用」。更新过程中 Codex 不会退出。', 'Prism will apply automatically once idle, or click Apply now anyway. Codex will not quit.'))
    ));
  } else if (phase === 'succeeded') {
    body.append(el('div', 'um-banner is-ok',
      el('strong', '', text('已热切换到 v' + current, 'Hot-reloaded to v' + current)),
      el('p', '', text('全部窗口、草稿、壁纸与配置均已保留。下次启动 Codex (Prism) 也会直接使用此版本。', 'All windows, drafts, wallpapers, and settings were preserved.'))
    ));
  } else if (['rolled-back', 'dirty', 'network', 'timeout', 'denied', 'rate', 'checksum', 'signature', 'manifest', 'extract', 'failed', 'rollback', 'incompatible', 'expired', 'disk-space', 'unpublished', 'offline'].includes(phase)) {
    const errBanner = el('div', 'um-banner is-err',
      el('strong', '', titleText),
      el('p', '', text(...(messages[phase] || messages.failed)))
    );
    if (phase === 'incompatible') {
      for (const hint of formatIncompatibleHints(error)) {
        errBanner.append(el('p', '', hint));
      }
    }
    if (error?.detail) {
      errBanner.append(el('code', 'um-err-detail', error.detail));
    }
    body.append(errBanner);
  }

  // Multi-version structured release notes area
  if (entries.length > 0 && !['dirty', 'network', 'timeout', 'denied', 'rate'].includes(phase)) {
    const notesLabel = entries.length > 1
      ? text('更新内容（包含 ' + entries.length + ' 个版本）', 'Release notes (' + entries.length + ' versions)')
      : text('更新内容', 'Release notes');
    const scroll = el('div', 'um-notes-scroll');
    entries.forEach((entry, idx) => {
      const verHead = el('div', 'um-ver-head',
        el('span', 'um-ver-badge' + (idx === 0 ? ' is-latest' : ''), 'v' + entry.version),
        entry.date ? el('span', 'um-ver-date', entry.date) : null
      );
      const block = el('section', 'um-ver-block', verHead, renderMarkdownBlocks(entry.text));
      scroll.append(block);
    });
    body.append(el('div', 'um-notes-section', el('div', 'um-notes-label', notesLabel), scroll));
  }

  if (typeof ui.updateLogs === 'string') {
    const logPre = el('pre', 'update-log-box um-log-box', ui.updateLogs || text('暂无守护进程日志。', 'No daemon logs yet.'));
    const logActions = el('div', 'wrap',
      button('chip', text('收起日志', 'Hide logs'), () => ui.clearUpdateLogs?.()),
      makeCopyDiagnosticsButton(ui, state)
    );
    body.append(logPre, logActions);
  }

  // Classic macOS Sparkle split footer: Left (Skip / Secondary) | Right (Remind Later + Primary Install)
  const left = el('div', 'um-footer-left');
  const right = el('div', 'um-footer-right');

  if (phase === 'available' && targetVer) {
    left.append(
      button('chip um-ghost', text('跳过此版本', 'Skip this version'), (ev) => ui.requestUpdate(ev, 'skip', targetVer, current)),
      makeUpdateLink(text('发布页 ↗', 'Release page ↗'), releaseUrl, 'chip um-ghost link-chip')
    );
    right.append(button('chip', text('稍后提醒', 'Remind me later'), (ev) => {
      ui.requestUpdate(ev, 'remindLater', targetVer, current);
      ui.closeUpdateModal?.();
    }));
    if (isVerifiedZip) {
      right.append(button('chip primary', text('立即更新', 'Install update'), (ev) => ui.requestUpdate(ev, 'apply', targetVer, current)));
    } else if (isGitOrBrew) {
      right.append(button('chip primary', text('一键升级到 v' + targetVer, 'Upgrade to v' + targetVer), (ev) => ui.requestUpdate(ev, 'upgrade', targetVer, current)));
    } else {
      right.append(makeUpdateLink(text('前往发布页下载', 'Download on GitHub'), releaseUrl, 'chip primary link-chip'));
    }
  } else if (phase === 'ready' && staged && targetVer) {
    left.append(button('chip um-ghost', text('跳过此版本', 'Skip this version'), (ev) => ui.requestUpdate(ev, 'skip', targetVer, current)));
    right.append(
      button('chip', text('稍后提醒', 'Remind me later'), (ev) => {
        ui.requestUpdate(ev, 'remindLater', targetVer, current);
        ui.closeUpdateModal?.();
      }),
      button('chip primary', text('立即应用', 'Apply update'), (ev) => ui.requestUpdate(ev, 'apply', targetVer, current))
    );
  } else if (phase === 'downloading') {
    left.append(
      button('chip um-ghost', text('取消下载', 'Cancel download'), (ev) => ui.requestUpdate(ev, 'cancelDownload', targetVer, current)),
      el('span', 'um-hint-inline', text('关闭窗口后会在后台继续下载', 'Continues in background if closed'))
    );
    right.append(
      button('chip', text('暂停下载', 'Pause'), (ev) => ui.requestUpdate(ev, 'pause', targetVer, current)),
      button('chip', text('收起窗口', 'Hide'), () => ui.closeUpdateModal?.())
    );
  } else if (phase === 'paused') {
    left.append(button('chip um-ghost', text('取消下载', 'Cancel download'), (ev) => ui.requestUpdate(ev, 'cancelDownload', targetVer, current)));
    right.append(
      button('chip', text('稍后提醒', 'Later'), (ev) => {
        ui.requestUpdate(ev, 'remindLater', targetVer, current);
        ui.closeUpdateModal?.();
      }),
      button('chip primary', text('继续更新', 'Resume update'), (ev) => ui.requestUpdate(ev, 'apply', targetVer, current))
    );
  } else if (phase === 'waiting-for-idle') {
    left.append(button('chip um-ghost', text('取消等待', 'Cancel'), (ev) => ui.requestUpdate(ev, 'cancelWait', targetVer, current)));
    right.append(
      button('chip', text('等空闲自动应用', 'Wait until idle'), () => ui.closeUpdateModal?.()),
      button('chip primary', text('仍然立即应用', 'Apply now anyway'), (ev) => ui.requestUpdate(ev, 'confirmBusy', targetVer, current, { confirmBusy: true }))
    );
  } else if (inProgress) {
    left.append(el('span', 'um-hint-inline', text('正在自动处理，无需退出 Codex…', 'Running automatically without quitting Codex…')));
    right.append(button('chip', text('后台运行', 'Hide'), () => ui.closeUpdateModal?.()));
  } else if (phase === 'succeeded') {
    if (canRollback && previous?.version && previous.version !== current) {
      if (ui.modalRollbackConfirm) {
        left.append(
          el('span', 'um-hint-inline', text('确认恢复到 v' + previous.version + '？（Codex 不退出）', 'Restore v' + previous.version + '?')),
          button('chip', text('取消', 'Cancel'), () => {
            ui.modalRollbackConfirm = false;
            ui.renderUpdateModal?.();
          }),
          button('chip primary', text('确认恢复', 'Confirm restore'), (ev) => {
            ui.modalRollbackConfirm = false;
            ui.requestUpdate(ev, 'rollback', previous.version, current);
          })
        );
      } else {
        left.append(button('chip um-ghost', text('恢复上一版 v' + previous.version, 'Restore v' + previous.version), () => {
          ui.modalRollbackConfirm = true;
          ui.renderUpdateModal?.();
        }));
      }
    }
    right.append(button('chip primary', text('完成', 'Done'), () => ui.closeUpdateModal?.()));
  } else if (phase === 'rolled-back') {
    left.append(
      button('chip', text('查看日志', 'View logs'), (ev) => ui.requestUpdate(ev, 'readLogs')),
      makeCopyDiagnosticsButton(ui, state, 'chip um-ghost'),
      makeUpdateLink(text('问题反馈 ↗', 'Report issue ↗'), issuesUrl, 'chip um-ghost link-chip')
    );
    right.append(button('chip primary', text('知道了', 'Got it'), (ev) => {
      ui.requestUpdate(ev, 'dismiss');
      ui.closeUpdateModal?.();
    }));
  } else if (['checksum', 'signature', 'manifest'].includes(phase)) {
    left.append(makeUpdateLink(text('打开发布页 ↗', 'Release page ↗'), releaseUrl, 'chip um-ghost link-chip'));
    right.append(
      button('chip', text('关闭', 'Close'), () => ui.closeUpdateModal?.()),
      button('chip primary', text('重新下载', 'Redownload'), (ev) => ui.requestUpdate(ev, hasVerifiedAsset ? 'redownload' : 'check', targetVer, current))
    );
  } else if (['network', 'timeout', 'denied', 'rate'].includes(phase)) {
    left.append(makeUpdateLink(text('打开发布页 ↗', 'Release page ↗'), releaseUrl, 'chip um-ghost link-chip'));
    right.append(
      button('chip', text('稍后', 'Later'), (ev) => { ui.requestUpdate(ev, 'dismiss'); ui.closeUpdateModal?.(); }),
      button('chip primary', text('重试', 'Retry'), (ev) => ui.requestUpdate(ev, 'check'))
    );
  } else if (phase === 'disk-space') {
    left.append(makeCopyDiagnosticsButton(ui, state, 'chip um-ghost'));
    right.append(
      button('chip', text('知道了', 'Dismiss'), (ev) => { ui.requestUpdate(ev, 'dismiss'); ui.closeUpdateModal?.(); }),
      button('chip primary', text('重试', 'Retry'), (ev) => ui.requestUpdate(ev, hasVerifiedAsset ? 'apply' : 'check', targetVer, current))
    );
  } else if (phase === 'dirty') {
    if (repoRoot) {
      left.append(button('chip', text('复制仓库路径', 'Copy repo path'), async () => {
        try { await navigator.clipboard.writeText(repoRoot); ui.toast(text('已复制仓库路径', 'Repository path copied')); } catch {}
      }));
    }
    right.append(
      button('chip', text('复制检查命令', 'Copy status cmd'), async () => {
        try { await navigator.clipboard.writeText('git status --short'); ui.toast(text('已复制 git status --short', 'Copied git status --short')); } catch {}
      }),
      button('chip primary', text('知道了', 'Close'), (ev) => { ui.requestUpdate(ev, 'dismiss'); ui.closeUpdateModal?.(); })
    );
  } else {
    left.append(
      button('chip', text('查看日志', 'View logs'), (ev) => ui.requestUpdate(ev, 'readLogs')),
      makeCopyDiagnosticsButton(ui, state, 'chip um-ghost'),
      makeUpdateLink(text('打开发布页 ↗', 'Release page ↗'), releaseUrl, 'chip um-ghost link-chip')
    );
    if (upgradeCommand) {
      right.append(button('chip', text('复制升级命令', 'Copy command'), async () => {
        try { await navigator.clipboard.writeText(upgradeCommand); ui.toast(text('已复制升级命令', 'Upgrade command copied')); } catch {}
      }));
    }
    right.append(button('chip primary', text('关闭', 'Close'), () => ui.closeUpdateModal?.()));
  }

  const footer = el('footer', 'um-footer', left, right);
  const winBox = el('section', 'um-window', header, body, footer);
  winBox.setAttribute('role', 'dialog');
  winBox.setAttribute('aria-modal', 'true');
  winBox.setAttribute('aria-label', titleText);
  winBox.dataset.phase = phase;
  winBox.tabIndex = -1;

  const backdrop = el('div', 'um-backdrop', winBox);
  backdrop.onclick = (ev) => {
    if (ev.target === backdrop) ui.closeUpdateModal?.();
  };
  return backdrop;
}
