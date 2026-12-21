#!/usr/bin/env node
/**
 * Codex Prism (macOS) — Interactive One-Click Manager & Human-Readable Doctor
 * Inspired by codex-prism-plus & lisijia666-sketch/codex-prism-mac.
 * Licensed under GPL-3.0-only
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getPaths, readConfig, readRuntimeState } from '../config/store.mjs';
import { daemonStatus, readExistingDaemonPid, stopDaemonAndWait } from '../daemon/daemon-lock.mjs';
import { discoverActiveCodexEndpoint, probeCodexPackage, probeCodexPackageSync } from '../platform/codex-env.mjs';
import {
  detectInstallOrigin,
  getLauncherAppPath,
  getScheduledTaskStatus,
  installEntrypoints,
  isInstalled,
  launchCodexAndEnsureDaemon,
  startDaemonDetached,
  uninstallEntrypoints,
} from '../platform/mac-launcher.mjs';
import { BASE_VERSION } from '../runtime/bundle-compiler.mjs';
import { createFullUpdater } from '../updates/full-updater.mjs';
import { runRuntimeHealthCheck } from '../updates/health-check.mjs';
import { selectReleaseNote } from '../updates/manifest.mjs';
import { readUpdateState, touchDaemonWake } from '../updates/state-store.mjs';
import { probeCodexCompat } from './probe-codex-compat.mjs';

const ISSUE_LABELS = Object.freeze({
  sidebarSurface: '侧栏容器选择器未命中（可能是新版 Codex 变更了侧栏结构）',
  sidebarBlur: '侧栏毛玻璃效果未生效（若非性能模式，说明侧栏选择器需适配）',
  sidebarTint: '侧栏底色不透明度异常（透明底色未按配置渲染）',
  workspaceOpaque: 'Codex 26.1212 工作区底板不透明，遮挡了底层壁纸',
  composerBodyOpaque: 'Codex 26.1212 输入框主体不透明，遮挡了底层壁纸',
  titlebarOverlap: '顶部标题栏与停靠的 Prism Dock 发生重叠',
});

const SIDEBAR_KIND_LABELS = Object.freeze({
  legacy: '旧版壳层 (data-app-shell-left-panel-appearance)',
  'left-panel-261212': 'Codex 26.1212 新壳层 (.app-shell-left-panel)',
  workspace: '工作区侧栏回退 (workspace > aside)',
});

function makeAnsi(enabled) {
  const wrap = (code) => (text) => (enabled ? `\x1b[${code}m${text}\x1b[0m` : String(text));
  return {
    bold: wrap('1'),
    dim: wrap('2'),
    cyan: wrap('36'),
    green: wrap('32'),
    yellow: wrap('33'),
    red: wrap('31'),
    magenta: wrap('35'),
  };
}

function parseNodeMajor(versionStr) {
  const m = String(versionStr || '').match(/v?(\d+)/);
  return m ? Number(m[1]) : 0;
}

function shortenHome(filePath, homeDir = os.homedir()) {
  const s = String(filePath || '');
  if (!s) return '';
  if (homeDir && s.startsWith(homeDir)) return `~${s.slice(homeDir.length)}`;
  return s;
}

function describeTriState(val, trueText, falseText, nullText = '未检测 / 当前页面无该元素') {
  if (val === true) return { icon: '✅', text: trueText };
  if (val === false) return { icon: '❌', text: falseText };
  return { icon: 'ℹ️', text: nullText };
}

export async function collectDoctorReport(homeDir = os.homedir()) {
  const paths = getPaths(homeDir);
  const pkg = await probeCodexPackage({ force: true, homeDir }).catch((err) => ({
    ok: false,
    error: err?.message || String(err),
  }));
  const endpoint = await discoverActiveCodexEndpoint({ verifyProcessOwner: true, homeDir });
  const {pid:daemonPid,issue:daemonLockIssue} = daemonStatus(homeDir);
  const state = readRuntimeState(homeDir);
  const task = getScheduledTaskStatus(homeDir);
  let cfg = null;
  try {
    cfg = fs.existsSync(paths.configFile) ? readConfig(homeDir) : null;
  } catch {}
  const launcherAppPath = getLauncherAppPath(homeDir);
  const launcherAppExists = fs.existsSync(launcherAppPath);
  const installOrigin = detectInstallOrigin();
  const updateState = readUpdateState(homeDir, {
    currentVersion: BASE_VERSION,
    installKind: installOrigin.kind,
    rootPath: installOrigin.stableRoot || installOrigin.repoRoot,
  });
  let probeRes = null;
  if (endpoint.reachable) {
    probeRes = await probeCodexCompat({ port: endpoint.port }).catch((err) => ({
      ok: false,
      error: err?.message || String(err),
    }));
  }
  const compatOk = !probeRes || Boolean(probeRes.ok);
  return {
    ok: Boolean(pkg?.ok && daemonPid && !daemonLockIssue && compatOk),
    nodeVersion: process.version,
    prismVersion: BASE_VERSION,
    installKind: installOrigin.kind,
    managedInstall: Boolean(installOrigin.managed),
    installed: isInstalled(homeDir),
    launcherAppPath,
    launcherAppExists,
    package: pkg,
    daemonPid,
    daemonAlive: Boolean(daemonPid),
    daemonLockIssue,
    scheduledTask: task,
    endpoint,
    state,
    updateState,
    compatProbe: probeRes,
    wallpaperConfigured: Boolean(cfg?.wallpaper?.file),
    wallpaperEnabled: Boolean(cfg?.wallpaper?.enabled),
    dataDir: paths.root,
  };
}

export function formatDoctorReport(report, { color = false, homeDir = os.homedir() } = {}) {
  const c = makeAnsi(Boolean(color && !process.env.NO_COLOR));
  const lines = [];
  const tips = [];

  lines.push(c.bold(c.cyan('━━━ Codex Prism (macOS) 体检与 26.1212 兼容诊断 ━━━')));

  // 1. Environment & App
  lines.push('');
  lines.push(c.bold('1. 基础环境与应用'));
  const kindLabels = {
    homebrew: 'Homebrew',
    git: 'Git 开发者源码',
    archive: report?.managedInstall ? '托管安装包（支持应用内在线更新）' : '独立压缩包',
  };
  if (report?.prismVersion || report?.installKind) {
    const verStr = report?.prismVersion ? `v${report.prismVersion}` : `v${BASE_VERSION}`;
    const kindStr = kindLabels[report?.installKind] || report?.installKind || '未知';
    lines.push(`  ✅ Codex Prism: ${verStr}（安装方式: ${kindStr}）`);
  }
  if (report?.updateState?.lifecycle && report.updateState.lifecycle !== 'idle') {
    const u = report.updateState;
    const extra = u.available ? ` -> v${u.available}` : '';
    lines.push(`  ℹ️ 更新协调器状态: ${u.lifecycle}${extra}`);
    if (u.lifecycle === 'rolled-back') {
      tips.push('最近一次更新未能启动并已自动回滚，建议选菜单 [8] 查看守护进程日志。');
    }
  }
  const nodeMajor = parseNodeMajor(report?.nodeVersion);
  if (nodeMajor >= 22) {
    lines.push(`  ✅ Node.js: ${report.nodeVersion}`);
  } else {
    lines.push(`  ⚠️ Node.js: ${report?.nodeVersion || '未知'}（建议升级到 Node.js >= 22）`);
    tips.push('请升级 Node.js 至 22 或更高版本（例如执行 `brew install node`）。');
  }

  const pkg = report?.package;
  if (pkg?.ok) {
    const ver = pkg.version ? ` v${pkg.version}` : '';
    lines.push(`  ✅ 官方 Codex 应用: ${pkg.bundlePath || pkg.installLocation || '已找到'}${ver}`);
  } else {
    lines.push(`  ❌ 官方 Codex 应用: 未找到（${pkg?.error || '请确认已安装 ChatGPT / Codex 桌面版'}）`);
    tips.push('请先安装 OpenAI Codex / ChatGPT macOS 桌面应用到 /Applications 目录。');
  }

  const appExists = Boolean(report?.launcherAppExists);
  const task = report?.scheduledTask;
  if (appExists) {
    lines.push(`  ✅ 启动器应用: ${shortenHome(report.launcherAppPath || '~/Applications/Codex (Prism).app', homeDir)}`);
  } else {
    lines.push('  ⚠️ 启动器应用: 未创建 ~/Applications/Codex (Prism).app');
    tips.push('运行菜单 [1] 或 `npm run install:codex` 以创建启动器并注册后台守护进程。');
  }
  if (task?.exists && task?.loaded) {
    lines.push(`  ✅ LaunchAgent 自启: 已注册且已加载（状态: ${task.state || 'loaded'}）`);
  } else if (task?.exists) {
    lines.push(`  ⚠️ LaunchAgent 自启: plist 已存在但未加载（状态: ${task.state || 'not-loaded'}）`);
    tips.push('运行菜单 [1] 或 `npm run install:codex` 重新加载 LaunchAgent。');
  } else {
    lines.push('  ⚠️ LaunchAgent 自启: 尚未安装');
    if (appExists) {
      tips.push('运行菜单 [1] 或 `npm run install:codex` 注册登录自启。');
    }
  }

  // 2. Daemon & CDP
  lines.push('');
  lines.push(c.bold('2. 守护进程与 CDP 实时注入'));
  const state = report?.state;
  if (report?.daemonLockIssue) {
    lines.push(`  ⚠️ 守护进程锁异常: ${report.daemonLockIssue}`);
    tips.push(`请检查 ${path.join(report.dataDir, 'daemon.lock')}，确认归属前请勿移除锁文件。`);
  }
  if (report?.daemonAlive) {
    const statusText = state?.status || 'running';
    const verText = state?.bundleVersion ? ` · bundle ${state.bundleVersion}` : '';
    lines.push(`  ✅ 后台守护进程: 运行中 (PID ${report.daemonPid}, 状态: ${statusText}${verText})`);
  } else if (!report?.daemonLockIssue) {
    lines.push('  ❌ 后台守护进程: 未运行');
    tips.push('运行菜单 [1] 或 `npm run install:codex` 启动后台守护进程。');
  }

  const ep = report?.endpoint;
  if (ep?.reachable) {
    const wins = Number(state?.attachedWindows || 0);
    lines.push(`  ✅ CDP 调试端口: 127.0.0.1:${ep.port}（来源: ${ep.source || 'active'}，已附着窗口: ${wins}）`);
    if (report?.daemonAlive && wins === 0) {
      lines.push('  ⚠️ 窗口附着: CDP 已连通，但当前未检测到已附着窗口（可等待数秒或重启守护进程）');
    }
  } else if (pkg?.bareCodexRunning) {
    lines.push('  ⚠️ CDP 调试端口: 未开启（检测到 Codex 正在以普通模式运行）');
    tips.push('Codex 当前是以普通图标启动的，没有调试端口。请选菜单 [2] 或执行 `npm run launch -- --restart` 自动重启并启用 Prism。');
  } else if (pkg?.running) {
    lines.push('  ⚠️ CDP 调试端口: 进程在运行但端口无响应（可能卡在启动弹窗）');
    tips.push('若 Codex 卡在启动界面，请选菜单 [2]，确认强制退出前请保存工作。');
  } else {
    lines.push('  ℹ️ CDP 调试端口: Codex 当前未启动');
    tips.push('使用 ~/Applications/Codex (Prism).app 或菜单 [2] 启动带 Prism 的 Codex。');
  }

  // 3. Codex 26.1212 Compatibility Probe
  lines.push('');
  lines.push(c.bold('3. Codex 26.1212 新壳层与渲染契约'));
  const probe = report?.compatProbe;
  if (!probe) {
    lines.push('  ℹ️ 尚未执行实时 DOM 探测（需先通过 Prism 启动 Codex 后再运行体检）');
  } else if (probe.error) {
    lines.push(`  ❌ 实时探测失败: ${probe.message || probe.error}`);
  } else {
    const layout = probe.layout || {};
    const sidebarLabel = layout.sidebar
      ? SIDEBAR_KIND_LABELS[layout.sidebar] || layout.sidebar
      : '未展开（侧栏已折叠或处于独立对话窗口）';
    lines.push(`  ${probe.ok ? '✅' : '❌'} DOM 契约总检: ${probe.ok ? '全部通过' : '发现兼容问题'}（主题: ${probe.theme || '未知'}，Prism: ${probe.prismVersion || '未注入'}）`);
    lines.push(`  ℹ️ 侧栏壳层代数: ${sidebarLabel}`);

    const missing = Array.isArray(probe.missingRequired) ? probe.missingRequired : [];
    const issues = Array.isArray(layout.issues) ? layout.issues : [];

    const blurInfo =
      layout.sidebarBlur === false && !issues.includes('sidebarBlur')
        ? { icon: 'ℹ️', text: '未启用（当前未开启壁纸或处于性能模式，属正常）' }
        : describeTriState(layout.sidebarBlur, '已生效', '未生效', '侧栏未展开或已跳过');
    lines.push(`  ${blurInfo.icon} 侧栏毛玻璃: ${blurInfo.text}`);

    const wsInfo =
      layout.workspaceClear === false && !issues.includes('workspaceOpaque')
        ? { icon: 'ℹ️', text: '当前未开启壁纸（保持默认主题底色）' }
        : describeTriState(layout.workspaceClear, '透明透底正常', '不透明（会遮挡壁纸）', '未检测到工作区行');
    lines.push(`  ${wsInfo.icon} 26.1212 工作区透底: ${wsInfo.text}`);

    const compInfo =
      layout.composerBodyClear === false && !issues.includes('composerBodyOpaque')
        ? { icon: 'ℹ️', text: '当前未开启壁纸（保持默认主题底色）' }
        : describeTriState(layout.composerBodyClear, '透明透底正常', '不透明（会遮挡壁纸）', '当前页无输入框主体');
    lines.push(`  ${compInfo.icon} 26.1212 输入框透底: ${compInfo.text}`);

    if (missing.length > 0) {
      lines.push(`  ❌ 缺失必需 DOM 节点: ${missing.join(', ')}`);
      tips.push(`检测到 Codex 页面缺少关键节点 (${missing.join(', ')})，可能需要更新 Codex Prism 适配规则。`);
    }

    if (issues.length > 0) {
      lines.push(`  ❌ 布局/壁纸兼容告警 (${issues.length}):`);
      for (const issue of issues) {
        lines.push(`     - ${issue}: ${ISSUE_LABELS[issue] || '渲染状态异常'}`);
      }
      tips.push('若刚升级 Codex 版本出现壁纸被遮挡，请先选菜单 [1] 重新安装刷新最新样式，或执行 `npm run probe` 查看详细 JSON。');
    } else if (!missing.length) {
      lines.push('  ✅ 布局与壁纸穿透: 无异常');
    }
  }

  // 4. Overall Conclusion & Actionable Tips
  lines.push('');
  const overallOk = Boolean(report?.ok);
  if (overallOk && tips.length === 0) {
    lines.push(c.bold(c.green('🎉 体检结论: 一切正常，Codex Prism 已就绪！')));
  } else if (overallOk) {
    lines.push(c.bold(c.yellow('✨ 体检结论: 核心组件正常，有少量可选提示：')));
  } else {
    lines.push(c.bold(c.red('🛠️ 体检结论: 发现需要处理的问题，请参考下方建议：')));
  }

  if (tips.length > 0) {
    const uniq = [...new Set(tips)];
    lines.push('');
    lines.push(c.bold('建议操作：'));
    for (const tip of uniq) {
      lines.push(`  • ${tip}`);
    }
  }
  lines.push(c.dim(`数据目录: ${shortenHome(report?.dataDir || '~/.codex-prism', homeDir)}`));
  return lines.join('\n');
}

async function waitForDaemonReady(homeDir = os.homedir(), maxLoops = 24) {
  let daemonPid = 0;
  let state = null;
  for (let i = 0; i < maxLoops; i++) {
    daemonPid = readExistingDaemonPid(homeDir);
    state = readRuntimeState(homeDir);
    if (
      daemonPid &&
      state?.daemonPid === daemonPid &&
      (state.attachedWindows > 0 ||
        state.status === 'waiting-for-codex' ||
        state.status === 'bare-codex-running')
    ) {
      if (state.attachedWindows > 0 || state.status === 'waiting-for-codex' || state.status === 'bare-codex-running') break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  const ok =
    Boolean(daemonPid) &&
    state?.daemonPid === daemonPid &&
    ['ready', 'waiting-for-codex', 'waiting-for-window', 'bare-codex-running'].includes(state.status);
  return { ok, daemonPid, state };
}

async function askYesNo(rl, prompt, defaultYes = true) {
  const hint = defaultYes ? '[Y/n]' : '[y/N]';
  const answer = (await rl.question(`${prompt} ${hint}: `)).trim().toLowerCase();
  if (!answer) return defaultYes;
  return answer === 'y' || answer === 'yes';
}

async function doInstallAndOptionallyLaunch(rl, { autoLaunch = true } = {}) {
  const c = makeAnsi(Boolean(process.stdout.isTTY));
  console.log(c.cyan('\n▶ 正在安装 / 更新 Codex Prism 启动器与后台守护进程...'));
  await stopDaemonAndWait();
  const entry = installEntrypoints();
  readConfig();
  startDaemonDetached();
  const waitRes = await waitForDaemonReady();
  if (waitRes.ok) {
    console.log(c.green(`✅ 安装完成！守护进程已运行 (PID ${waitRes.daemonPid})`));
    if (entry.launcherAppPath) {
      console.log(c.dim(`   启动器位置: ${shortenHome(entry.launcherAppPath)}`));
    }
    if (entry.managedRoot) {
      console.log(c.dim(`   托管运行目录: ${shortenHome(entry.managedRoot)}（安装完成后可删除原下载目录，后续可直接在 Prism Dock 内一键在线更新）`));
    }
  } else {
    console.log(c.red('❌ 守护进程未能正常拉起，请查看 ~/.codex-prism/daemon.log'));
    return;
  }
  if (autoLaunch) {
    await doLaunchInteractive(rl);
  }
}

async function doLaunchInteractive(rl) {
  const c = makeAnsi(Boolean(process.stdout.isTTY));
  console.log(c.cyan('\n▶ 正在启动 Codex (Prism)...'));
  let res = await launchCodexAndEnsureDaemon(undefined, { restart: false });
  if (res.ok) {
    const mode = res.alreadyDebuggable ? '已切换到正在运行的 Prism 实例' : '已启动并接入 Prism';
    console.log(c.green(`✅ ${mode}（CDP 端口 127.0.0.1:${res.port}）`));
    return;
  }
  if (res.bareCodexRunning) {
    console.log(c.yellow('⚠️ 检测到 ChatGPT / Codex 当前正在普通模式下运行（未开启 Prism 调试端口）。'));
    const confirm = await askYesNo(rl, '是否自动关闭当前普通 Codex 并重启启用 Codex Prism？', true);
    if (!confirm) {
      console.log(c.dim('已取消重启。'));
      return;
    }
    console.log(c.cyan('▶ 正在安全重启 Codex 并挂载 Prism...'));
    res = await launchCodexAndEnsureDaemon(undefined, { restart: true });
  } else if (res.stuckStartup) {
    console.log(c.yellow('⚠️ Codex 启动超时（可能卡在启动弹窗，CDP 端口无响应）。'));
    const confirm = await askYesNo(rl, '强制退出可能丢失未保存内容，是否清理卡住的 Codex 进程并重新启动？', false);
    if (!confirm) {
      console.log(c.dim('已取消清理重启。'));
      return;
    }
    console.log(c.cyan('▶ 正在清理卡死进程并重新启动 Codex (Prism)...'));
    res = await launchCodexAndEnsureDaemon(undefined, { restart: true, forceStuck: true });
  }

  if (res.ok) {
    console.log(c.green(`✅ 启动成功！CDP 端口 127.0.0.1:${res.port}`));
  } else {
    console.log(c.red(`❌ 启动失败: ${res.message || res.error || '未知错误'}`));
  }
}

async function doDoctorAndAutoFix(rl) {
  const c = makeAnsi(Boolean(process.stdout.isTTY));
  console.log(c.cyan('\n▶ 正在执行环境与 Codex 26.1212 兼容性全面体检...'));
  const report = await collectDoctorReport();
  console.log('');
  console.log(formatDoctorReport(report, { color: Boolean(process.stdout.isTTY) }));

  const needsDaemonFix = !report.daemonAlive || !report.launcherAppExists;
  const needsRestartFix = Boolean(report.package?.bareCodexRunning);
  if (report.package?.ok && (needsDaemonFix || needsRestartFix)) {
    console.log('');
    const ok = await askYesNo(rl, '检测到可一键自动修复的项目，是否立即修复？', true);
    if (ok) {
      if (needsDaemonFix) {
        await doInstallAndOptionallyLaunch(rl, { autoLaunch: false });
      }
      if (needsRestartFix) {
        await doLaunchInteractive(rl);
      }
      await new Promise((r) => setTimeout(r, 1200));
      console.log(c.cyan('\n▶ 正在复检修复结果...'));
      const after = await collectDoctorReport();
      console.log('');
      console.log(formatDoctorReport(after, { color: Boolean(process.stdout.isTTY) }));
    }
  }
}

function formatTerminalBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function formatTerminalEta(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  if (sec < 60) return `剩余约 ${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return s > 0 ? `剩余约 ${m}m ${s}s` : `剩余约 ${m}m`;
}

export function renderDownloadProgressLine(st) {
  const pct = Math.max(0, Math.min(100, Number(st?.progress) || 0));
  const width = 20;
  const filled = Math.round((pct / 100) * width);
  const bar = '█'.repeat(filled) + '░'.repeat(width - filled);
  const sizePart = `${formatTerminalBytes(st?.bytes || 0)}${st?.totalBytes ? ` / ${formatTerminalBytes(st.totalBytes)}` : ''}`;
  const speedPart = st?.speedBps > 0 ? ` · ${formatTerminalBytes(st.speedBps)}/s` : '';
  const etaPart = st?.etaSeconds > 0 ? ` · ${formatTerminalEta(st.etaSeconds)}` : '';
  return `  下载 [${bar}] ${String(pct).padStart(3, ' ')}%  ${sizePart}${speedPart}${etaPart}`;
}

async function doCheckAndUpgrade(rl) {
  const isTty = Boolean(process.stdout.isTTY);
  const c = makeAnsi(isTty);
  const origin = detectInstallOrigin();
  const homeDir = os.homedir();
  let showingProgressLine = false;
  let lastLoggedPhase = '';
  const flushProgressLine = () => {
    if (showingProgressLine) {
      process.stdout.write('\n');
      showingProgressLine = false;
    }
  };
  const updater = createFullUpdater({
    homeDir,
    origin,
    compatMode: false,
    getCodexVersion: () => {
      try { return probeCodexPackageSync({ homeDir })?.version || ''; } catch { return ''; }
    },
    healthCheckImpl: (opts) => runRuntimeHealthCheck(opts),
    notify(st) {
      if (st?.phase === 'downloading') {
        const line = renderDownloadProgressLine(st);
        if (isTty) {
          process.stdout.write(`\r\x1b[2K${c.cyan(line)}`);
          showingProgressLine = true;
        } else if (st.progress === 100 || lastLoggedPhase !== 'downloading') {
          console.log(line);
        }
        lastLoggedPhase = 'downloading';
        return;
      }
      flushProgressLine();
      if (st?.phase && st.phase !== lastLoggedPhase && ['verifying', 'applying', 'restarting', 'health-check'].includes(st.phase)) {
        const phaseLabels = {
          verifying: '▶ 正在校验签名、哈希与界面代码...',
          applying: '▶ 正在切换版本并热重载守护进程...',
          restarting: '▶ 正在等待新版守护进程接管...',
          'health-check': '▶ 正在执行更新后运行健康检查...',
        };
        if (phaseLabels[st.phase]) console.log(c.dim(phaseLabels[st.phase]));
      }
      lastLoggedPhase = st?.phase || '';
    },
  });
  const before = updater.state();

  if (before.lifecycle === 'rolled-back') {
    console.log(c.yellow('\n⚠️ 上一次更新未能正常启动，已恢复到上一个可用版本。可选择菜单 [8] 查看日志。'));
  } else if (before.canRollback && before.previous?.version && before.previous.version !== BASE_VERSION) {
    const wantRollback = await askYesNo(rl, `检测到可恢复的上一版本 v${before.previous.version}，是否回滚到上一版？（选 N 继续检查新版本）`, false);
    if (wantRollback) {
      console.log(c.cyan(`▶ 正在恢复到 v${before.previous.version}...`));
      const rb = await updater.command(null, { action: 'rollback' });
      if (rb?.ok) {
        console.log(c.green(`✅ 已恢复到 v${before.previous.version}，壁纸与配置保持不变。`));
      } else {
        console.log(c.red(`❌ 回滚失败: ${updater.state().error?.detail || rb?.code || 'unknown'}`));
      }
      return;
    }
  }

  console.log(c.cyan(`\n▶ 正在检查正式版更新清单（当前 v${BASE_VERSION}，安装方式: ${origin.kind}）...`));
  const checkRes = await updater.command(null, { action: 'check' });
  const st = updater.state();

  if (!checkRes?.ok) {
    const code = st.phase || checkRes?.code || 'network';
    if (code === 'unpublished') {
      console.log(c.dim('ℹ️ 仓库暂未发布正式 Release。'));
    } else if (['signature', 'checksum', 'manifest'].includes(code)) {
      console.log(c.red(`❌ 更新清单校验失败 (${code})，当前版本没有变化。`));
      console.log(c.dim(`   发布页: ${st.releaseUrl}`));
    } else if (code === 'incompatible') {
      console.log(c.yellow(`⚠️ 当前环境不满足新版要求：${st.error?.detail || ''}`));
    } else {
      console.log(c.red(`❌ 暂时无法连接更新服务器 (${code})，当前版本仍可使用。`));
      console.log(c.dim(`   发布页: ${st.releaseUrl}`));
    }
    return;
  }

  if (!checkRes.available || !st.available) {
    console.log(c.green(`✅ 当前已是最新版本（本机 v${BASE_VERSION} / 线上 v${st.published || BASE_VERSION}）。`));
    return;
  }

  console.log(c.green(`✨ 发现新版本 v${st.available}：${st.releaseUrl}`));
  const cleanNoteLines = (raw) => String(raw || '')
    .split(/\r?\n/)
    .filter(l => {
      const t = l.trim();
      if (/^-{3,}$/.test(t)) return false;
      if (/^\*\*\[(?:下载|Download)[^\]]*\]\(https?:\/\/[^)]+\)\*\*/i.test(t)) return false;
      if (/^\[(?:中文指南|English guide|SHA-256|签名清单|完整安装包)[^\]]*\]\(https?:\/\/[^)]+\)(?:\s*[·|]\s*\[[^\]]+\]\([^)]+\))+$/i.test(t)) return false;
      return true;
    })
    .map(l => l.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1'));
  const entries = Array.isArray(st.changelog) && st.changelog.length
    ? st.changelog
    : (st.releaseNotes ? [{ version: st.available, date: '', notes: st.releaseNotes }] : []);
  if (entries.length) {
    console.log(c.dim(entries.length > 1 ? `\n更新说明（汇总 ${entries.length} 个版本）：` : '\n更新说明：'));
    let printed = 0;
    for (const item of entries) {
      if (printed >= 18) break;
      const bodyLines = cleanNoteLines(selectReleaseNote(item.notes, 'zh-CN')).filter(l => l.trim());
      if (!bodyLines.length) continue;
      console.log(c.bold(`  [v${item.version}${item.date ? ' · ' + item.date : ''}]`));
      for (const l of bodyLines) {
        if (printed >= 18) break;
        console.log('    ' + l);
        printed++;
      }
    }
    console.log('');
  }

  if (origin.kind === 'archive' && !st.hasVerifiedAsset) {
    console.log(c.yellow('ℹ️ 当前版本尚未附带签名压缩包清单，请从上方链接下载新版压缩包，解压后双击 Codex-Prism-Manager.command 选 [1] 覆盖安装（壁纸与配置会自动保留）。'));
    return;
  }

  const methodLabel = origin.kind === 'archive' ? '签名压缩包校验安装' : origin.kind;
  const ok = await askYesNo(rl, `是否立即通过 ${methodLabel} 升级到 v${st.available}？（应用时只会重新加载 Prism，Codex 不会退出）`, true);
  if (!ok) {
    console.log(c.dim('已取消升级。'));
    return;
  }
  console.log(c.cyan(`▶ 正在下载/校验并应用 v${st.available}...`));
  const applyRes = await updater.command(null, { action: 'apply', version: st.available, confirmBusy: true });
  flushProgressLine();
  touchDaemonWake(homeDir);
  const after = updater.state();
  if (applyRes?.ok && after.lifecycle === 'succeeded') {
    console.log(c.green(`✅ 升级完成，后台已接管 v${st.available}。`));
    return;
  }
  if (after.lifecycle === 'rolled-back') {
    console.log(c.yellow('⚠️ 新版无法正常启动。已恢复到上一个可用版本。请选菜单 [8] 查看日志。'));
    return;
  }
  const code = after.phase || applyRes?.code || 'failed';
  if (code === 'dirty') {
    console.log(c.yellow('⚠️ 检测到 Git 工作区有未提交修改。Prism 没有改动你的文件。'));
    console.log(c.dim('   可在仓库目录执行: git status --short'));
  } else if (code === 'disk-space') {
    console.log(c.red(`❌ 磁盘可用空间不足：${after.error?.detail || ''}`));
  } else if (['signature', 'checksum', 'manifest'].includes(code)) {
    console.log(c.red('❌ 更新包校验失败。文件已删除，当前版本没有变化。'));
    console.log(c.dim(`   发布页: ${after.releaseUrl}`));
  } else {
    console.log(c.red(`❌ 自动升级失败 (${code}): ${after.error?.detail || ''}`));
    if (origin.upgradeCommand) {
      console.log(c.dim(`   可在终端手动运行: ${origin.upgradeCommand}`));
    }
  }
}

function doShowRecentLogs() {
  const c = makeAnsi(Boolean(process.stdout.isTTY));
  const { logFile } = getPaths();
  if (!fs.existsSync(logFile)) {
    console.log(c.dim('\nℹ️ 暂无守护进程日志（~/.codex-prism/daemon.log 尚未生成）。'));
    return;
  }
  const raw = fs.readFileSync(logFile, 'utf8');
  const tail = raw.split(/\r?\n/).filter(Boolean).slice(-25);
  console.log(c.cyan(`\n━━━ 最近 ${tail.length} 行守护进程日志 (${shortenHome(logFile)}) ━━━`));
  console.log(tail.length ? tail.join('\n') : c.dim('（日志文件为空）'));
}

export async function runInteractiveManager() {
  const c = makeAnsi(Boolean(process.stdout.isTTY));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    while (true) {
      const pkg = await probeCodexPackage({ force: true }).catch(() => ({ ok: false }));
      const daemonPid = readExistingDaemonPid();
      const ep = await discoverActiveCodexEndpoint({ verifyProcessOwner: false }).catch(() => ({ reachable: false }));
      const appExists = fs.existsSync(getLauncherAppPath());

      console.log('');
      console.log(c.bold(c.magenta('╔══════════════════════════════════════════════════════╗')));
      console.log(c.bold(c.magenta('║          Codex Prism (macOS) 一键管理与体检中心       ║')));
      console.log(c.bold(c.magenta('╚══════════════════════════════════════════════════════╝')));
      const codexBadge = pkg?.ok ? c.green(`Codex ${pkg.version || '已安装'}`) : c.red('未找到 Codex');
      const daemonBadge = daemonPid ? c.green(`守护进程 #${daemonPid}`) : c.yellow('守护进程未运行');
      const cdpBadge = ep?.reachable
        ? c.green(`CDP :${ep.port}`)
        : pkg?.bareCodexRunning
          ? c.yellow('普通模式运行中')
          : c.dim('未启动');
      const appBadge = appExists ? c.green('启动器就绪') : c.yellow('未安装启动器');
      console.log(`状态: ${codexBadge}  |  ${daemonBadge}  |  ${cdpBadge}  |  ${appBadge}`);
      console.log('');
      console.log('  [1] 🚀 一键安装 / 更新并启动 Codex (Prism)');
      console.log('  [2] ▶️  启动 / 重启 Codex (Prism)（含卡死启动恢复）');
      console.log('  [3] 🩺 一键体检与 Codex 26.1212 兼容诊断（支持自动修复）');
      console.log('  [4] ⬆️  检查并在线更新 / 恢复上一版');
      console.log('  [5] ⏹️  停止后台守护进程');
      console.log('  [6] 🧹 卸载（保留壁纸与个人设置）');
      console.log('  [7] 🗑️  彻底卸载（同时删除壁纸与全部本地配置）');
      console.log('  [8] 📜 查看后台守护进程最近日志（排错用）');
      console.log('  [0] 退出');
      console.log('');

      let choice = '';
      try {
        choice = (await rl.question(c.bold('请选择操作编号 [0-8]: '))).trim();
      } catch {
        break;
      }

      try {
        if (choice === '0' || choice.toLowerCase() === 'q') {
          console.log(c.dim('再见！平时可直接从「应用程序 → Codex (Prism)」启动。'));
          break;
        } else if (choice === '1') {
          await doInstallAndOptionallyLaunch(rl, { autoLaunch: true });
        } else if (choice === '2') {
          await doLaunchInteractive(rl);
        } else if (choice === '3') {
          await doDoctorAndAutoFix(rl);
        } else if (choice === '4') {
          await doCheckAndUpgrade(rl);
        } else if (choice === '5') {
          const stopRes = await stopDaemonAndWait();
          console.log(
            stopRes.wasRunning
              ? c.green(`✅ 后台守护进程已停止（PID ${stopRes.pid}）。`)
              : c.dim('ℹ️ 后台守护进程当前未在运行。')
          );
        } else if (choice === '6') {
          const ok = await askYesNo(rl, '确认卸载启动器与自启服务（保留 ~/.codex-prism 壁纸与设置）？', false);
          if (ok) {
            await stopDaemonAndWait();
            const rm = uninstallEntrypoints({ purge: false });
            console.log(c.green(`✅ 卸载完成（已清理 ${rm.removed.length} 项），您的壁纸和设置已保留。`));
          } else {
            console.log(c.dim('已取消卸载。'));
          }
        } else if (choice === '7') {
          const ans = (await rl.question(c.red('⚠️ 这将永久删除 ~/.codex-prism 下全部壁纸与配置！输入 DELETE 确认: '))).trim();
          if (ans === 'DELETE') {
            await stopDaemonAndWait();
            const rm = uninstallEntrypoints({ purge: true });
            console.log(c.green(`✅ 彻底卸载完成（已清理 ${rm.removed.length} 项）。`));
          } else {
            console.log(c.dim('输入不匹配，已取消彻底卸载。'));
          }
        } else if (choice === '8') {
          doShowRecentLogs();
        } else {
          console.log(c.yellow('请输入有效的数字编号 0-8。'));
        }
      } catch (err) {
        console.log(c.red(`❌ 执行出错: ${err?.message || err}`));
      }
    }
  } finally {
    rl.close();
  }
}

if (
  process.argv[1] &&
  fs.existsSync(process.argv[1]) &&
  import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href
) {
  await runInteractiveManager();
}
