// On a phone the whole hold screen fits: the hold, every manifest price and the Load & Dispatch
// button are on screen, with one ship (shift 1) or five (shift 5), and a tapped load flies.
// Run with --mobile, at the device's own size and at 390x844.
import { assert, cellPoint, openFirstLoad, press, pressEl, startShift } from './lib.mjs';

async function offscreen(page) {
  return page.evaluate(() => {
    // seen, not just laid out: corners and middle are on screen and nothing clips or covers them
    const inside = (el) => {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)) return false;
      const pts = [[r.left + 3, r.top + 3], [r.right - 3, r.bottom - 3], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
      return pts.every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
    };
    const out = [];
    if (!inside(document.querySelector('.pack-grid'))) out.push('the hold');
    if (!inside(document.querySelector('[data-act="commit"]'))) out.push('Load & Dispatch');
    const strip = document.querySelector('.tray-list');
    for (const v of document.querySelectorAll('.tray-piece .t-val')) {
      v.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (!inside(v)) out.push(`price ${v.textContent}`);
    }
    strip.scrollLeft = 0;
    return out;
  });
}

export default async ({ page, url }) => {
  for (const level of [5, 1]) {
    await startShift(page, url, level);
    await openFirstLoad(page);
    const off = await offscreen(page);
    assert(off.length === 0, `shift ${level}, off screen on a ${page.viewportSize().width}x${page.viewportSize().height} phone: ${off.join(', ')}`);
    if (level === 5) {
      // the tallest hold
      const big = await page.$('.ship-chip:has-text("Leviathan")');
      await big.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      const box = await big.boundingBox();
      await press(page, box.x + box.width / 2, box.y + box.height / 2);
      const offBig = await offscreen(page);
      assert(offBig.length === 0, `shift 5 Leviathan hold, off screen: ${offBig.join(', ')}`);
    }
  }
  await pressEl(page, '.tray-piece');
  const cell = await cellPoint(page, 1, 1);
  await press(page, cell.x, cell.y);
  await pressEl(page, '[data-act="commit"]');
  const flying = await page.evaluate(() => window.__dispatch.store.getState().ships.some((s) => s.status === 'flying'));
  assert(flying, 'the tapped load should be in flight');
};
