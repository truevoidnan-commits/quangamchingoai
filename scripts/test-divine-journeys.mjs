import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { registry } from '../src/lib/divineRegistry.js';
const url = 'http://127.0.0.1:41903/quy-hu.html';
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: {
    width: 1440,
    height: 900
  },
  reducedMotion: 'reduce'
});
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => {
  if (r.status() >= 400) errors.push(r.url());
});
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text());
});
try {
  await page.goto(url);
  await page.waitForSelector('#journey details', {
    state: 'attached'
  });
  assert.equal(await page.locator('#journey details').count(), 42);
  assert.equal(await page.locator('#journey details a[href*="phase="]').count(), 504);
  await page.locator('#journey select').selectOption('new');
  assert.equal(await page.locator('#journey details').count(), 29);
  for (let v of ['Đế Kiếm', 'nghich menh']) {
    await page.locator('#journey input').fill(v);
    assert.equal(await page.locator('#journey details').count(), 1);
  }
  let records = [];
  for (let id of registry.map(r => r.powerId)) {
    let r = await page.evaluate(async id => {
      const {
        paintJourney
      } = await import('/src/components/cultivation/divineMotion.js');
      const {
        journey
      } = await import('/scripts/quy-hu-fixtures.mjs');
      const imgs = await Promise.all(['van-hoa/seal-', 'van-hoa/world-', 'thien-khai/province-', 'quy-nhat/source-'].map(async p => {
        let i = new Image();
        i.src = '/src/assets/images/' + p + id + '.webp';
        await i.decode();
        return i;
      }));
      let count = 0;
      for (let stage = 1; stage <= 4; stage++) for (let phase = 1; phase <= 3; phase++) {
        let q = journey(new URLSearchParams({
          journey: stage,
          powerId: id,
          phase
        })).state.quyHu;
        const div = q.bodies.origin.divine;
        if (q.stage !== stage || div.sources[0].power !== id) throw Error('journey ' + id);
        let c = document.createElement('canvas');
        c.width = 480;
        c.height = 270;
        c.dataset.progress = stage === 1 ? div.exp[0] / 150000 : 1;
        let draw = paintJourney(c, imgs.slice(Math.max(0, stage - 2), stage), id, stage, phase);
        draw({
          t: .22
        });
        const first = c.toDataURL('image/webp', .65);
        draw({
          t: .69
        });
        const middle = c.toDataURL('image/webp', .65);
        draw({
          t: 1
        });
        let end = c.toDataURL('image/webp', .65);
        if (first === middle || middle === end || end.length < 1200) throw Error(id + ' ' + stage + ' ' + phase + ' blank or still');
        count++;
      }
      return count;
    }, id);
    assert.equal(r, 12);
    records.push([id, r]);
  }
  assert.deepEqual(errors, []);
  assert.equal(records.length, 42);
  console.log(records.length, 'x 12 PASS');
} finally {
  await browser.close();
}
