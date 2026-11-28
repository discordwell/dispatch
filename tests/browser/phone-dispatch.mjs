// On a phone the whole hold screen fits: every manifest price and the Load & Dispatch button are on
// screen, and a tapped load flies. Run with --mobile, at the device's own size and at 390x844.
import { assert, cellPoint, openFirstLoad, press, pressEl, startShift } from './lib.mjs';

export default async ({ page, url }) => {
  await startShift(page, url);
  await openFirstLoad(page);
  const offscreen = await page.evaluate(() => {
    const inside = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    };
    const out = [];
    if (!inside(document.querySelector('[data-act="commit"]'))) out.push('Load & Dispatch');
    const strip = document.querySelector('.tray-list');
    for (const v of document.querySelectorAll('.tray-piece .t-val')) {
      v.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (!inside(v)) out.push(`price ${v.textContent}`);
    }
    strip.scrollLeft = 0;
    return out;
  });
  assert(offscreen.length === 0, `off screen on a ${page.viewportSize().width}px phone: ${offscreen.join(', ')}`);
  await pressEl(page, '.tray-piece');
  const cell = await cellPoint(page, 1, 1);
  await press(page, cell.x, cell.y);
  await pressEl(page, '[data-act="commit"]');
  const flying = await page.evaluate(() => window.__dispatch.store.getState().ships.some((s) => s.status === 'flying'));
  assert(flying, 'the tapped load should be in flight');
};
