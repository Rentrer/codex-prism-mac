/* Codex Prism · GPL-3.0-only · Isolated Chromium style invalidation regression.
 * Run with npm run test:css. No connection to the desktop client. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolveChromiumLaunchOptions} from './browser-launch.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const css = readFileSync(new URL('../src/runtime/theme-styles.css',import.meta.url), 'utf8');
// Deliberately reproduce the old nested selector in the positive control only.
const trigger = `
html[data-codex-prism-enabled="1"] #root {
  & [data-app-shell-frame]:has([data-app-shell-surface-backing]) {
    & [data-app-shell-main-surface] [data-settings-panel] [class~="electron:bg-surface"]:not(.settings-dialog-content) {
      background:transparent!important;
    }
  }
}`;
const sizes = [1000, 7500];
const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];

async function measure(page, client, sheet, count) {
  await page.evaluate(({sheet,count})=>{
    document.querySelector('style').textContent=sheet;
    document.querySelector('#rows').innerHTML=
      '<div class="line"><i></i><span class="text">x</span><b></b><em></em></div>'.repeat(count / 5);
    void document.body.offsetHeight;
  }, {sheet,count});
  const affected=[];
  function capture({value}) {
    for (const e of value) {
      if (!['UpdateLayoutTree','RecalculateStyles'].includes(e.name)) continue;
      const n=e.args?.elementCount ?? e.args?.endData?.elementCount ?? e.args?.data?.elementCount;
      if (Number.isFinite(n)) affected.push(n);
    }
  }
  client.on('Tracing.dataCollected',capture);
  await client.send('Tracing.start',{categories:'devtools.timeline',transferMode:'ReportEvents'});
  try {
    await page.evaluate(()=>{
      const p=document.querySelector('#probe');
      for(let i=0;i<7;i++) {
        p.textContent='0:0'+i;
        void document.body.offsetHeight;
      }
    });
  } finally {
    const done=new Promise(r=>client.once('Tracing.tracingComplete',r));
    await client.send('Tracing.end');
    await done;
    client.off('Tracing.dataCollected',capture);
  }
  assert.ok(affected.length>=5,'Missing Chrome trace elementCount samples. Check browser version.');
  return median(affected);
}

test('local text replacements should not restyle the whole timeline',{timeout:30000},async t=>{
  const launch=resolveChromiumLaunchOptions(chromium);
  const browser=await chromium.launch({...launch,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.setContent(`<html data-codex-prism-enabled="1" data-codex-prism-wallpaper="1" data-codex-prism-skin="warm">
    <head><style></style></head><body><div id="root"><div data-app-shell-frame>
    <div data-app-shell-surface-backing></div><main data-app-shell-main-surface>
    <div id="rows"></div><span id="probe">0:00</span></main></div></div></body></html>`);
  const client=await page.context().newCDPSession(page);
  const result=[];
  for(const count of sizes) {
    const current=await measure(page,client,css,count);
    const control=await measure(page,client,css+'\n'+trigger,count);
    result.push({count,current,control});
  }
  t.diagnostic('Chromium '+browser.version()+' '+JSON.stringify(result));
  // Allow fixed overhead and small differences between Chromium versions.
  // Revalidate the positive control after Chromium changes.
  if(result[1].control <= result[0].control*2) t.diagnostic('Old selector no longer amplifies work. Recheck the fixture on this Chromium build.');
  assert.ok(result[1].current <= Math.max(50,result[0].current*2),
    'Affected element count grows with transcript size. Inspect the CSS selectors.');
});
