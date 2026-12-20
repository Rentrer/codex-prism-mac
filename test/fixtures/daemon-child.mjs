/* Codex Prism · GPL-3.0-only. Run the daemon with isolated storage and no real CDP endpoint. */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { runDaemon, WINDOW_STATUS } from '../../src/daemon/daemon.mjs';
import { readRuntimeState } from '../../src/config/store.mjs';

const [homeDir,scenario] = process.argv.slice(2);
if (!process.send || !homeDir || !['signal','flag','connect'].includes(scenario)) {
  throw Error('This fixture requires an isolated test home and a parent process.');
}
const log = event => fs.appendFileSync(path.join(homeDir,'events'),event+'\n');
const pending = Promise.withResolvers();

class Session {
  constructor(id) { this.id=id; }
  async connect() {
    log('connect '+this.id);
    if (scenario==='connect') {
      process.send('pending');
      await pending.promise;
    }
  }
  onBinding() { log('bind'); }
  async installOnNewDocument() { log('install'); }
  async evaluate(expr) {
    if (expr===WINDOW_STATUS) {
      process.send('pending');
      // A signal races the returning health check. For stop.flag the call never returns.
      return pending.promise;
    }
    log(expr.includes('__codexPrismDispose') ? 'dispose' : 'unexpected');
    return true;
  }
  async removeOnNewDocument() {
    log('remove');
    if (scenario==='signal') pending.resolve('');
    await delay(30);
    if (readRuntimeState(homeDir)) log('late state');
  }
  close() {
    if (!this.closed) log('close '+this.id);
    this.closed=true;
    if (scenario==='connect') pending.resolve();
  }
}

await runDaemon({homeDir},{
  CdpSession:Session,
  discoverActiveCodexEndpoint:async()=>({reachable:true,port:12345,wsPath:'/fixture'}),
  listEligiblePages:async()=>['one','two'].map(id=>({id,webSocketDebuggerUrl:id})),
});
