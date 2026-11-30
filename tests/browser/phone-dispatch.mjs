// On a phone the whole hold screen fits (hold, the loading ship's chip, every manifest price and readout figure,
// Load & Dispatch) with one ship or five, own or hired, and a tapped load flies. Run on phones and narrow windows.
import { assert, cellPoint, dockPoint, openFirstLoad, placeOne, press, pressEl, startShift } from './lib.mjs';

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
    const active = document.querySelector('.ship-chip.active');
    if (active && !inside(active)) out.push("the loading ship's chip");
    const strip = document.querySelector('.tray-list');
    for (const v of document.querySelectorAll('.tray-piece .t-val')) {
      v.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (!inside(v)) out.push(`price ${v.textContent}`);
    }
    strip.scrollLeft = 0;
    for (const f of document.querySelectorAll('.pack-readout span')) if (!inside(f)) out.push(f.textContent);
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
      for (let n = 0; n < 3; n++) await placeOne(page);
      const offPacked = await offscreen(page);
      assert(offPacked.length === 0, `shift 5 Leviathan hold, three pieces in, off screen: ${offPacked.join(', ')}`);
      // a hired Leviathan, whose readout adds Hire and Net
      await pressEl(page, '[data-act="cancel"]');
      const offer = await page.evaluate(() => {
        const d = window.__dispatch;
        const pick = () => {
          const s = d.store.getState();
          return s.npcOffers.find((o) => o.shipClass === 'Leviathan' && s.requests.some((r) => r.status === 'active' && r.originId === o.nearCityId));
        };
        for (let i = 0; i < 400 && !pick(); i++) d.tick(500);
        return pick();
      });
      const at = await dockPoint(page, offer.nearCityId);
      await press(page, at.x, at.y);
      await pressEl(page, `[data-hire="${offer.id}"]`);
      for (let n = 0; n < 3; n++) await placeOne(page);
      const offHired = await offscreen(page);
      assert(offHired.length === 0, `shift 5 hired Leviathan, three pieces in, off screen: ${offHired.join(', ')}`);
    }
  }
  await pressEl(page, '.tray-piece');
  const cell = await cellPoint(page, 1, 1);
  await press(page, cell.x, cell.y);
  await pressEl(page, '[data-act="commit"]');
  const flying = await page.evaluate(() => window.__dispatch.store.getState().ships.some((s) => s.status === 'flying'));
  assert(flying, 'the tapped load should be in flight');
};
