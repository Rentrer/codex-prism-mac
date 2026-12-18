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
function updateCard(ui) {
  const {
    phase,
    current,
    available,
    published,
    installKind,
    releaseUrl,
    upgradeCommand,
  } = ui.update;
  const busy = ['checking', 'updating', 'verifying', 'restarting'].includes(phase);
  const canAutoUpgrade = installKind === 'homebrew' || installKind === 'git';
  const viaLabel = installKind === 'homebrew'
    ? text('Homebrew 自动升级并热重启', 'Homebrew upgrade + auto reload')
    : text('Git 拉取并热重启', 'Git pull + auto reload');
  const messages = {
    idle: [
      '手动检查 GitHub 正式版，前后端将统一升级至同一版本。',
      'Manually check GitHub releases. Frontend and daemon stay on one unified version.',
    ],
    checking: ['正在检查 GitHub 正式版…', 'Checking GitHub for releases…'],
    current: published && published !== current
      ? [
          '本机版本（v' + current + '）高于 GitHub 正式版 v' + published + '，无需更新。',
          'Your local build (v' + current + ') is newer than release v' + published + '.',
        ]
      : ['已是最新版本。', 'You are up to date.'],
    available: canAutoUpgrade
      ? [
          '发现新版本 v' + available + '，支持一键统一升级（' + viaLabel + '），设置与壁纸将完整保留。',
          'v' + available + ' is available. One-click unified upgrade (' + viaLabel + ') preserves all settings and wallpapers.',
        ]
      : [
          '发现新版本 v' + available + '。下载新版解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装即可，壁纸与设置自动保留。',
          'v' + available + ' is available. Download the archive and run Codex-Prism-Manager.command [1] to upgrade in place; settings and wallpapers stay intact.',
        ],
    updating: [
      '正在升级到 v' + (available || '') + '，请稍候（完成后将自动热重启，无需重开 Codex）…',
      'Upgrading to v' + (available || '') + '… Daemon will auto-reload without restarting Codex.',
    ],
    verifying: ['正在校验磁盘版本和界面代码…','Verifying the installed version and UI…'],
    ready: ['新版后台已就绪。','The new daemon is ready.'],
    restarting: [
      '版本校验通过，正在等待新版后台接管…',
      'Version verified. Waiting for the new daemon…',
    ],
    manual: [
      '当前为独立压缩包安装，请打开发布页下载新版，解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装（无需先卸载旧版）。',
      'Archive installation detected. Download the latest release and run Codex-Prism-Manager.command [1] to upgrade in place.',
    ],
    dirty: [
      '检测到当前 Git 仓库有未提交的本地修改，为保护你的改动未自动拉取。请先提交或暂存后再试。',
      'Uncommitted local Git changes detected. Commit or stash them before auto-upgrading.',
    ],
    unpublished: ['暂未找到正式发布的版本。', 'No published release found yet.'],
    incompatible: ['线上版本格式暂不兼容，请前往发布页查看说明。', 'Release format is incompatible. Check the releases page.'],
    network: ['无法连接 GitHub，请检查网络后重试。', 'Cannot reach GitHub. Check your connection and try again.'],
    timeout: ['连接或升级超时，请核对本地版本后重试。', 'Connection or upgrade timed out. Check the installed version before retrying.'],
    denied: ['GitHub 拒绝访问，请检查网络或稍后重试。', 'GitHub denied access. Check your connection and try again.'],
    rate: ['GitHub 暂时限制了请求，请稍后重试。', 'GitHub request limit reached. Try again later.'],
    expired: ['版本信息已过期，请重新检查更新。', 'The update check expired. Please check again.'],
    failed: [
      '无法确认升级完成，请核对本地版本和后台状态后重试。',
      'Auto-upgrade did not finish. Copy the command to run in Terminal or open the releases page.',
    ],
    offline: ['守护进程未响应，请检查 Prism 是否正在运行。', 'No response from the Prism daemon.'],
  };

  const detail = note(text(...(messages[phase] || messages.idle)));
  detail.setAttribute('role', 'status');
  const check = button(
    'chip',
    text('检查更新', 'Check for updates'),
    (ev) => ui.requestUpdate(ev, 'check'),
    icon('reload', 14),
    text('检查更新', 'Check for updates')
  );
  check.disabled = busy;
  const actions = el('div', 'wrap update-actions', check);

  if (phase === 'available' && available && canAutoUpgrade) {
    const label = text('一键升级到 v' + available, 'Upgrade to v' + available);
    const cmdPreview = installKind === 'git' ? text('Git 快进到发布标签','Git fast-forward to the release tag') : upgradeCommand;
    const question = text(
      '确认将前后端统一升级到 v' + available + '？（将执行 ' + cmdPreview + ' 并自动热重启后台，壁纸与配置完整保留，无需重开 Codex）',
      'Upgrade both daemon and UI to v' + available + '? Runs ' + cmdPreview + ' and reloads automatically without restarting Codex.'
    );
    const upBtn = button('chip primary', label, (ev) => {
      if (ev.isTrusted) ui.ask(question, label, (event) => ui.requestUpdate(event, 'upgrade', available, current));
    });
    actions.append(upBtn);
  }

  if (upgradeCommand && ['failed', 'timeout', 'dirty'].includes(phase)) {
    const copyLabel = text('复制升级命令', 'Copy upgrade command');
    const copyBtn = button('chip', copyLabel, async () => {
      try {
        await navigator.clipboard.writeText(upgradeCommand);
        ui.toast(text('已复制升级命令，可在终端粘贴运行', 'Upgrade command copied'));
      } catch {
        ui.toast(upgradeCommand);
      }
    });
    actions.append(copyBtn);
  }

  if (releaseUrl && ['available', 'manual', 'failed', 'dirty', 'incompatible'].includes(phase)) {
    const relLink = el('a', 'chip link-chip', text('打开发布页', 'Release notes'));
    relLink.href = releaseUrl;
    relLink.target = '_blank';
    relLink.rel = 'noopener noreferrer';
    actions.append(relLink);
  }

  const badge = el('span', 'update-version', el('i'), 'v' + current);
  const group = card(heading(text('软件更新', 'Software updates'), badge), detail, actions);
  group.classList.add('update-card');
  group.dataset.phase = phase;
  return group;
}
