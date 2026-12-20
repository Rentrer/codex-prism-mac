/* GPL-3.0-only. Standalone probes for 5b94844. Use the project's own isolated
 * renderer fixtures without adding hooks to production or changing test files. */
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

function cases() {
  test('audit: roster via host configuration', async t => {
    const p = await strollFixture(t);
    await p.clock.runFor(7100);
    assert.equal(await p.locator('[data-cp-strolling]').count(), 1);
    const cfg = normalizeConfig({...workSettings, smartVideo:false, petWorkbench:false,
      mascot:{...workSettings.mascot, species:'cat'}});
    await p.evaluate(c => window.__codexPrismApplyHostState(c,false), cfg);
    await p.clock.runFor(1000);
    assert.equal(await p.locator('[data-mascot-id=cat]').count(), 1);
  });

  test('audit: root mask and compaction', async t => {
    const p = await usagePair(t);
    console.log(await p.evaluate(() => {
      const root = document.querySelector('#root');
      root.setAttribute('aria-hidden','true');
      document.body.dataset.scrollLocked = '';
      usage('one',32000);
      const during = percentages();
      root.removeAttribute('aria-hidden');
      delete document.body.dataset.scrollLocked;
      const after = percentages();
      usage('one',44000);
      const next = percentages();
      usage('one',93000);
      notify('thread/compacted','one');
      const chip = document.querySelector('.cp-pb-chip[data-role=ctx]');
      return {during,after,next,compact:percentages(),warn:chip.dataset.warn,title:chip.title};
    }));
  });

  test('audit: delayed Spectrum read', async t => {
    const cfg = normalizeConfig({smartVideo:true,mascot:{enabled:false},wallpaper:{...SPECTRUM,enabled:true}});
    const page = await fixture(t,cfg);
    await page.evaluate(() => {
      window.records = [];
      window.reads = 0;
      const original = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = async function() {
        if (++window.reads === 13) {
          window.records.push(['delay',document.querySelector('video').currentTime]);
          await new Promise(r => setTimeout(r,1700));
        }
        return original.call(this);
      };
    });
    await transferWallpaper({evaluate:expression=>page.evaluate(expression)},cfg);
    await page.evaluate(settings=>window.__codexPrismApplyHostState(settings,true),cfg);
    await page.waitForFunction(()=>document.querySelector('video.cp-wp-media')?.currentTime>0,null,{timeout:6000});
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.playbackRate = 2;
      for (const type of ['waiting','stalled','seeking','ended','playing']) {
        v.addEventListener(type,()=>records.push([type,v.currentTime]));
      }
    });
    await page.waitForTimeout(10000);
    console.log(await page.evaluate(() => {
      const v = document.querySelector('video'), ranges = v.buffered;
      return {reads,records,current:v.currentTime,duration:v.duration,
        start:ranges.length?ranges.start(0):null,end:ranges.length?ranges.end(ranges.length-1):null};
    }));
  });

  test('audit: direct stage API during a walk', async t => {
    const p = await strollFixture(t);
    await p.clock.runFor(7100);
    assert.equal(await p.locator('[data-cp-strolling]').count(), 1);
    await p.evaluate(() => {
      window.errs = [];
      window.theRig.setState({mascot:'r:k1'});
    });
    await p.clock.runFor(1000);
    console.log('heartbeat exceptions',await p.evaluate(()=>[errs.length,errs[0]]));
    // The fixture also checks for exceptions outside the instrumented heartbeat.
  });

  test('audit: state reads during Vial animation', async t => {
    const p = await usagePair(t);
    await p.locator('.cp-pb-chip[data-role=ctx]').click();
    await p.waitForTimeout(350);
    assert.equal(await p.locator('.pv-cv').count(), 1);
    await p.evaluate(() => {
      window.calls = window.vialFrames = window.queries = 0;
      const main = document.querySelector('main'), query = main.querySelectorAll;
      main.querySelectorAll = function(q) {
        if (q === '[data-content-search-turn-key],[data-turn-id]') window.queries++;
        return query.call(this,q);
      };
    });
    await p.waitForTimeout(1100);
    console.log('Vial',await p.evaluate(()=>({calls,vialFrames,queries})));
  });
}

const fixture = new URL('../../test/renderer.browser.mjs', import.meta.url);
const changes = [
  ['rig = mascotRig.mountDualMascotStage(stage, state);','rig = window.theRig = mascotRig.mountDualMascotStage(stage, state);'],
  ['behavior.stroll && advanceStroll(now)',
   'behavior.stroll && (()=>{try{return advanceStroll(now)}catch(e){if (!window.errs) throw e; window.errs.push(e.message)}})()'],
  ['function computeResolvedState() {','function computeResolvedState() { window.calls++;'],
  ['const calmAmbient = !model.live.streaming','window.vialFrames++; const calmAmbient = !model.live.streaming'],
];
// Instrument only the last two cases. Keep the ordinary configuration path unmodified.
const setup = `
  let measuredScript = script;
  if (/audit: (direct|state reads)/.test(t.name)) {
    for (const [from,to] of ${JSON.stringify(changes)}) {
      assert.ok(measuredScript.includes(from), 'Probe needs review for this build');
      measuredScript = measuredScript.replace(from,to);
    }
  }
`;
const suite = readFileSync(fixture,'utf8')
  .replaceAll('../src/',new URL('../../src/',import.meta.url).href)
  .replace('createRequire(import.meta.url)', 'createRequire('+JSON.stringify(fixture.href)+')')
  .replace('  await page.evaluate(source => {',setup+'  await page.evaluate(source => {')
  .replace('}, script);','}, measuredScript);');
const dir = mkdtempSync(join(tmpdir(),'prism-renderer-audit-'));
try {
  const file = join(dir,'audit.mjs');
  writeFileSync(file,suite+'\n('+cases.toString()+')();\n');
  const child = spawnSync(process.execPath,['--test','--test-name-pattern=^audit:|^Prism Spectrum|^shared usage keeps the composer',file],
    {stdio:'inherit',cwd:fileURLToPath(new URL('../../',import.meta.url))});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} finally { rmSync(dir,{recursive:true,force:true}); }
