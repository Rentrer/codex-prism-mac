/* Codex Prism · GPL-3.0-only · Post-Codex-update automatic recovery tests. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARMED_RECOVERY_WINDOW_MS,
  buildRecoveryDialogScript,
  createUpdateRecovery,
} from '../src/daemon/update-recovery.mjs';

const bare = (extra = {}) => ({
  ok: true,
  bareCodexRunning: true,
  running: true,
  mainPids: [4201],
  cdpPorts: [],
  version: '26.1213',
  build: '50002',
  ...extra,
});

const attached = (extra = {}) => ({
  ok: true,
  bareCodexRunning: false,
  running: true,
  mainPids: [4100],
  cdpPorts: [9341],
  version: '26.1212',
  build: '50001',
  ...extra,
});

const exited = (extra = {}) => ({
  ok: true,
  bareCodexRunning: false,
  running: false,
  mainPids: [],
  cdpPorts: [],
  version: '26.1213',
  build: '50002',
  ...extra,
});

test('recovery never prompts on bare Codex without a prior attached session or version change', async () => {
  let prompts = 0;
  let launches = 0;
  const tick = createUpdateRecovery({
    log: () => {},
    ask: async () => { prompts++; return true; },
    launch: async () => { launches++; return { ok: true, launched: true, port: 9341 }; },
    probe: async () => exited(),
  });

  // Cold start where user opened bare Codex directly (same version, never attached)
  tick(bare({ version: '26.1212', build: '50001' }));
  tick(bare({ version: '26.1212', build: '50001' }));
  tick(bare({ version: '26.1212', build: '50001' }));
  await Promise.resolve();
  tick(exited({ version: '26.1212', build: '50001' }));
  await Promise.resolve();

  assert.equal(prompts, 0);
  assert.equal(launches, 0);
});

test('recovery requires two consecutive bare probes after a version/build change and relaunches once on clean exit', async () => {
  const logs = [];
  let prompts = 0;
  let launches = 0;
  let currentTime = 1_000_000;

  const tick = createUpdateRecovery({
    log: (m) => logs.push(m),
    ask: async () => { prompts++; return true; },
    launch: async () => { launches++; return { ok: true, launched: true, port: 9341 }; },
    probe: async () => exited(),
    now: () => currentTime,
  });

  // Establish prior known version during healthy attached session
  tick(attached());
  assert.equal(prompts, 0);

  // Codex self-updates to 26.1213/50002 and restarts bare
  // First bare probe must NOT prompt yet (gives CDP endpoint time to come up)
  tick(bare());
  await Promise.resolve();
  assert.equal(prompts, 0);

  // Second consecutive bare probe triggers prompt once
  tick(bare());
  tick(bare());
  await Promise.resolve();
  assert.equal(prompts, 1);
  assert.equal(launches, 0);

  // User quits Codex cleanly -> triggers re-probe and single CDP relaunch
  tick(exited());
  tick(exited());
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(launches, 1);

  // Same bare key must not re-prompt even if bare appears again
  tick(bare());
  tick(bare());
  await Promise.resolve();
  assert.equal(prompts, 1);
  assert.ok(logs.some((l) => /armed/i.test(l)));
  assert.ok(logs.some((l) => /launched/i.test(l)));
});

test('recovery also triggers after an attached session transitions to a new bare PID even if version string is unchanged', async () => {
  let prompts = 0;
  let launches = 0;
  const tick = createUpdateRecovery({
    log: () => {},
    ask: async () => { prompts++; return true; },
    launch: async () => { launches++; return { ok: true, launched: true, port: 9341 }; },
    probe: async () => exited({ version: '26.1212', build: '50001' }),
  });

  tick(attached({ version: '26.1212', build: '50001', mainPids: [4100] }));
  tick(bare({ version: '26.1212', build: '50001', mainPids: [4300] }));
  assert.equal(prompts, 0);
  tick(bare({ version: '26.1212', build: '50001', mainPids: [4300] }));
  await Promise.resolve();
  assert.equal(prompts, 1);

  tick(exited({ version: '26.1212', build: '50001' }));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(launches, 1);
});

test('decline, expiry, early exit, CDP reconnect, and live re-probe all prevent relaunch', async () => {
  // 1. Decline
  {
    let prompts = 0, launches = 0;
    const tick = createUpdateRecovery({
      log: () => {},
      ask: async () => { prompts++; return false; },
      launch: async () => { launches++; return { ok: true, launched: true }; },
      probe: async () => exited(),
    });
    tick(attached());
    tick(bare());
    tick(bare());
    await Promise.resolve();
    tick(exited());
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(prompts, 1);
    assert.equal(launches, 0);
  }

  // 2. Armed window expires after 10 minutes
  {
    let now = 5_000_000;
    let launches = 0;
    const logs = [];
    const tick = createUpdateRecovery({
      log: (m) => logs.push(m),
      ask: async () => true,
      launch: async () => { launches++; return { ok: true, launched: true }; },
      probe: async () => exited(),
      now: () => now,
    });
    tick(attached());
    tick(bare());
    tick(bare());
    await Promise.resolve();
    now += ARMED_RECOVERY_WINDOW_MS + 1;
    tick(exited());
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(launches, 0);
    assert.ok(logs.some((l) => /expired/i.test(l)));
  }

  // 3. Early exit before user answers dialog discards stale reply
  {
    let resolveAsk;
    let launches = 0;
    const tick = createUpdateRecovery({
      log: () => {},
      ask: () => new Promise((r) => { resolveAsk = r; }),
      launch: async () => { launches++; return { ok: true, launched: true }; },
      probe: async () => exited(),
    });
    tick(attached());
    tick(bare());
    tick(bare());
    tick(exited());
    resolveAsk(true);
    await new Promise((r) => setTimeout(r, 15));
    tick(exited());
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(launches, 0);
  }

  // 4. Reconnecting with CDP cancels armed recovery
  {
    let launches = 0;
    const tick = createUpdateRecovery({
      log: () => {},
      ask: async () => true,
      launch: async () => { launches++; return { ok: true, launched: true }; },
      probe: async () => exited(),
    });
    tick(attached());
    tick(bare());
    tick(bare());
    await Promise.resolve();
    tick(attached({ version: '26.1213', build: '50002', mainPids: [4900] }));
    tick(exited());
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(launches, 0);
  }

  // 5. Re-probe shows Codex already reopened -> skip launch
  {
    let launches = 0;
    const tick = createUpdateRecovery({
      log: () => {},
      ask: async () => true,
      launch: async () => { launches++; return { ok: true, launched: true }; },
      probe: async () => bare({ mainPids: [5100] }),
    });
    tick(attached());
    tick(bare());
    tick(bare());
    await Promise.resolve();
    tick(exited());
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(launches, 0);
  }
});

test('prompt and launch failures are logged cleanly without throwing', async () => {
  const logs = [];
  const tick1 = createUpdateRecovery({
    log: (m) => logs.push(m),
    ask: async () => { throw new Error('osascript denied'); },
    launch: async () => ({ ok: true }),
    probe: async () => exited(),
  });
  tick1(attached());
  tick1(bare());
  tick1(bare());
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(logs.some((l) => /prompt failed/i.test(l)));

  const logs2 = [];
  const tick2 = createUpdateRecovery({
    log: (m) => logs2.push(m),
    ask: async () => true,
    launch: async () => { throw new Error('spawn failed'); },
    probe: async () => exited(),
  });
  tick2(attached());
  tick2(bare());
  tick2(bare());
  await Promise.resolve();
  tick2(exited());
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(logs2.some((l) => /recovery failed/i.test(l)));
});

test('buildRecoveryDialogScript produces safe localized AppleScript with No default and 90s timeout', () => {
  const zh = buildRecoveryDialogScript('zh-CN');
  assert.match(zh, /default button "否"/);
  assert.match(zh, /giving up after 90/);
  assert.match(zh, /10 分钟/);

  const en = buildRecoveryDialogScript('en-US');
  assert.match(en, /default button "No"/);
  assert.match(en, /giving up after 90/);
  assert.match(en, /10 minutes/);
});

test('recovery forwards AbortSignal to prompt and skips launch if aborted before exit', async () => {
  const ac = new AbortController();
  let seenSignal = null;
  let launches = 0;
  let woken = 0;

  const tick = createUpdateRecovery({
    signal: ac.signal,
    log: () => {},
    ask: async ({ signal }) => { seenSignal = signal; return true; },
    launch: async () => { launches++; return { ok: true, launched: true, port: 9341 }; },
    probe: async () => exited(),
    onLaunched: () => { woken++; },
  });

  tick(attached());
  tick(bare());
  tick(bare());
  await Promise.resolve();
  assert.equal(seenSignal, ac.signal);

  ac.abort();
  tick(exited());
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(launches, 0);
  assert.equal(woken, 0);
});

test('recovery invokes onLaunched callback after successful CDP relaunch', async () => {
  let wokenPort = 0;
  const tick = createUpdateRecovery({
    log: () => {},
    ask: async () => true,
    launch: async () => ({ ok: true, launched: true, port: 9345 }),
    probe: async () => exited(),
    onLaunched: (res) => { wokenPort = res.port; },
  });

  tick(attached());
  tick(bare());
  tick(bare());
  await Promise.resolve();
  tick(exited());
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(wokenPort, 9345);
});

