// The hold stays put while it is packed: placing pieces (and the readout growing with them) never
// moves the grid under the pointer, for an own ship and a hired one. Run on a desk and on phones.
import { assert, dockPoint, press, pressEl, startShift } from './lib.mjs';

const gridBox = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('.pack-grid').getBoundingClientRect();
    return `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
  });

/** Places every manifest piece that fits, each at the first cell the hold accepts it on. */
async function packAll(page, start) {
  for (let n = 0; n < 8; n++) {
    const piece = await page.$('.tray-piece:not(.held)');
    if (!piece) return;
    const b = await piece.boundingBox();
    await press(page, b.x + b.width / 2, b.y + b.height / 2);
    const spot = await page.evaluate(() => {
      const ov = window.__dispatch.ui.overlay;
      for (const c of document.querySelectorAll('.pcell')) {
        const r = c.getBoundingClientRect();
        ov.pointer = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        const o = ov.heldOrigin();
        if (o && ov.heldValidAt(o)) return ov.pointer;
      }
      return null;
    });
    if (!spot) return;
    await press(page, spot.x, spot.y);
    const now = await gridBox(page);
    assert(now === start, `the hold moved from ${start} to ${now} after placing piece ${n + 1}`);
  }
}

export default async ({ page, url }) => {
  await startShift(page, url);
  const dock = await page.evaluate(() => window.__dispatch.store.getState().requests.find((r) => r.status === 'active').originId);
  for (const button of ['[data-load]', '[data-hire]']) {
    const p = await dockPoint(page, dock);
    await press(page, p.x, p.y);
    if (!(await page.$(button))) continue;
    await pressEl(page, button);
    await page.waitForSelector('.pack-overlay.show');
    await packAll(page, await gridBox(page));
    await pressEl(page, '[data-act="cancel"]');
  }
};
