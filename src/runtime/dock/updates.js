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

function pickLocalizedNotes(releaseNotes) {
  if (!releaseNotes || typeof releaseNotes !== 'object') return '';
  const zh = releaseNotes['zh-CN'] || '';
  const en = releaseNotes.en || '';
  return text(zh || en, en || zh);
}

function updateCard(ui) {
  const state = ui.update || {};
  const {
    phase = 'idle',
    current = UI_VERSION,
    available,
    published,
    installKind = 'archive',
    hasVerifiedAsset = false,
    releaseUrl = 'https://github.com/Rentrer/codex-prism-mac/releases',
    releaseNotes = null,
    upgradeCommand = '',
    repoRoot = '',
    bytes = 0,
    totalBytes = 0,
    progress = 0,
    previous = null,
    canRollback = false,
    staged = null,
  } = state;

  const issuesUrl = 'https://github.com/Rentrer/codex-prism-mac/issues';
  const busy = ['checking', 'downloading', 'verifying', 'applying', 'updating', 'restarting', 'health-check'].includes(phase);
  const isGitOrBrew = installKind === 'homebrew' || installKind === 'git';
  const isVerifiedZip = installKind === 'archive' && Boolean(hasVerifiedAsset);
  const viaLabel = installKind === 'homebrew'
    ? text('Homebrew 自动升级并热重启', 'Homebrew upgrade + auto reload')
    : installKind === 'git'
      ? text('Git 拉取并热重启', 'Git pull + auto reload')
      : text('签名压缩包校验安装并热重启', 'Signed ZIP verify + auto reload');

  const messages = {
    idle: [
      '支持空闲时自动检查版本信息（不自动下载安装），也可随时手动检查正式版。',
      'Checks release metadata when idle (never auto-downloads or installs), or check manually anytime.',
    ],
    checking: ['正在检查正式版更新清单…', 'Checking for signed release updates…'],
    current: published && published !== current
      ? [
          '本机版本（v' + current + '）高于正式版 v' + published + '，无需更新。',
          'Your local build (v' + current + ') is newer than release v' + published + '.',
        ]
      : ['已是最新版本。', 'You are up to date.'],
    available: isGitOrBrew
      ? [
          '发现新版本 v' + available + '，支持一键统一升级（' + viaLabel + '），设置与壁纸将完整保留。',
          'v' + available + ' is available. One-click unified upgrade (' + viaLabel + ') preserves all settings and wallpapers.',
        ]
      : isVerifiedZip
        ? [
            '发现已签名的新版本 v' + available + '，可下载校验并就地切换版本目录（设置与壁纸完整保留，Codex 不会退出）。',
            'Signed release v' + available + ' is available. Download, verify, and switch version directory without restarting Codex.',
          ]
        : [
            '发现新版本 v' + available + '。下载新版解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装即可，壁纸与设置自动保留。',
            'v' + available + ' is available. Download the archive and run Codex-Prism-Manager.command [1] to upgrade in place; settings and wallpapers stay intact.',
          ],
    downloading: [
      '正在下载 v' + (available || '') + '（' + formatByteSize(bytes) + (totalBytes ? ' / ' + formatByteSize(totalBytes) : '') + '）…',
      'Downloading v' + (available || '') + ' (' + formatByteSize(bytes) + (totalBytes ? ' / ' + formatByteSize(totalBytes) : '') + ')…',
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
          'v' + (available || staged.version || '') + ' is verified and ready. Applying reloads Prism only without quitting Codex.',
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
      '更新已完成，新版 Prism 已接管全部窗口。',
      'Update succeeded. The new Prism runtime is active.',
    ],
    'rolled-back': [
      '新版无法正常启动。已恢复到上一个可用版本。',
      'The new version could not start cleanly. Restored the previous working version.',
    ],
    manual: [
      '当前为独立压缩包安装，请打开发布页下载新版，解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装（无需先卸载旧版）。',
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
    rollback: ['未能完成回滚，请查看日志或手动恢复。', 'Automatic rollback could not complete. Inspect logs for details.'],
    failed: [
      '无法确认升级完成，请核对本地版本和后台状态后重试。',
      'Auto-upgrade did not finish. Inspect logs, run the upgrade command, or open the releases page.',
    ],
    offline: ['守护进程未响应，请检查 Prism 是否正在运行。', 'No response from the Prism daemon.'],
  };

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

  const makeLink = (label, href) => {
    const link = el('a', 'chip link-chip', label);
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  };

  // Primary install/download actions
  if (phase === 'available' && available) {
    if (isGitOrBrew) {
      const label = text('一键升级到 v' + available, 'Upgrade to v' + available);
      const cmdPreview = installKind === 'git' ? text('Git 快进到发布标签', 'Git fast-forward to the release tag') : upgradeCommand;
      const question = text(
        '确认将前后端统一升级到 v' + available + '？（将执行 ' + cmdPreview + ' 并自动热重启后台，壁纸与配置完整保留，无需重开 Codex）',
        'Upgrade both daemon and UI to v' + available + '? Runs ' + cmdPreview + ' and reloads automatically without restarting Codex.'
      );
      const upBtn = button('chip primary', label, (ev) => {
        if (ev.isTrusted) ui.ask(question, label, (event) => ui.requestUpdate(event, 'upgrade', available, current));
      });
      actions.append(upBtn);
    } else if (isVerifiedZip) {
      const dlBtn = button('chip', text('下载更新', 'Download update'), (ev) => ui.requestUpdate(ev, 'download', available, current));
      const applyLabel = text('下载并应用 v' + available, 'Download & apply v' + available);
      const applyQuestion = text(
        '下载已签名的 v' + available + ' 并应用？应用时只会重新加载 Prism，Codex 不会退出，壁纸与设置自动保留。',
        'Download and apply signed v' + available + '? Only Prism reloads; Codex will not quit and all settings stay intact.'
      );
      const applyBtn = button('chip primary', applyLabel, (ev) => {
        if (ev.isTrusted) ui.ask(applyQuestion, applyLabel, (event) => ui.requestUpdate(event, 'apply', available, current));
      });
      actions.append(dlBtn, applyBtn);
    }
  } else if (phase === 'downloading') {
    actions.append(button('chip', text('暂停下载', 'Pause'), (ev) => ui.requestUpdate(ev, 'pause', available, current)));
  } else if (phase === 'paused') {
    actions.append(
      button('chip primary', text('继续下载', 'Resume download'), (ev) => ui.requestUpdate(ev, 'resume', available, current)),
      button('chip', text('取消', 'Cancel'), (ev) => ui.requestUpdate(ev, 'cancelDownload', available, current))
    );
  } else if (phase === 'ready' && staged && available) {
    const label = text('应用更新 v' + available, 'Apply v' + available);
    const question = text(
      '确认立即应用 v' + available + '？应用时只会重新加载 Prism，Codex 不会退出。',
      'Apply verified v' + available + ' now? Only Prism reloads; Codex stays open.'
    );
    actions.append(button('chip primary', label, (ev) => {
      if (ev.isTrusted) ui.ask(question, label, (event) => ui.requestUpdate(event, 'apply', available, current));
    }));
  } else if (phase === 'waiting-for-idle') {
    const forceLabel = text('仍然立即应用', 'Apply now anyway');
    actions.append(
      button('chip primary', forceLabel, (ev) => ui.requestUpdate(ev, 'confirmBusy', available, current, { confirmBusy: true })),
      button('chip', text('取消', 'Cancel'), (ev) => ui.requestUpdate(ev, 'cancelWait', available, current))
    );
  }

  // Categorized failure recovery actions (Section 7)
  if (['network', 'timeout', 'rate', 'denied'].includes(phase)) {
    actions.append(
      button('chip primary', text('重试', 'Retry'), (ev) => ui.requestUpdate(ev, 'check')),
      makeLink(text('打开发布页', 'Release page'), releaseUrl),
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
      makeLink(text('打开问题反馈', 'Report issue'), issuesUrl),
      button('chip primary', text('知道了', 'Got it'), (ev) => ui.requestUpdate(ev, 'dismiss'))
    );
  } else if (['signature', 'checksum', 'manifest'].includes(phase)) {
    actions.append(
      button('chip primary', text('重新下载', 'Redownload'), (ev) => ui.requestUpdate(ev, hasVerifiedAsset ? 'redownload' : 'check', available, current)),
      makeLink(text('打开发布页', 'Release page'), releaseUrl)
    );
  } else if (phase === 'failed' || phase === 'rollback' || phase === 'extract') {
    actions.append(button('chip', text('查看日志', 'View logs'), (ev) => ui.requestUpdate(ev, 'readLogs')));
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
    actions.append(makeLink(text('打开发布页', 'Release page'), releaseUrl));
  } else if (releaseUrl && ['available', 'manual', 'incompatible'].includes(phase)) {
    actions.append(makeLink(text('打开发布页', 'Release notes'), releaseUrl));
  }

  // Manual rollback chip when a previous working version is available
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

  // Progress bar for downloading / paused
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

  // Localized release notes (safe text node only)
  const noteText = pickLocalizedNotes(releaseNotes);
  if (noteText && ['available', 'downloading', 'paused', 'downloaded', 'ready', 'waiting-for-idle'].includes(phase)) {
    const notesBox = el('div', 'update-notes', noteText);
    parts.push(notesBox);
  }

  parts.push(actions);

  // Inline log tail viewer when requested via [查看日志]
  if (typeof ui.updateLogs === 'string') {
    const logPre = el('pre', 'update-log-box', ui.updateLogs || text('暂无守护进程日志。', 'No daemon logs yet.'));
    const hideLogs = button('chip', text('收起日志', 'Hide logs'), () => ui.clearUpdateLogs());
    parts.push(logPre, el('div', 'wrap', hideLogs));
  }

  const group = card(...parts);
  group.classList.add('update-card');
  group.dataset.phase = phase;
  return group;
}
