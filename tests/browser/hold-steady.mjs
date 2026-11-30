// The hold stays put while it is packed: placing pieces (and the readout growing with them) never
// moves the grid under the pointer, for an own ship and a hired one, nor does a ship landing mid-pack.
// Run on a desk and on phones.
import { assert, dockPoint, openFirstLoad, placeOne, press, pressEl, startShift } from './lib.mjs';

const gridBox = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('.pack-grid').getBoundingClientRect();
    return `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
  });

/** Places every manifest piece that fits, each at the first cell the hold accepts it on. */
async function packAll(page, start) {
  for (let n = 0; n < 8; n++) {
    if (!(await placeOne(page))) return;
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

  // Shift 2 has two ships: send one away, pack with the other, and let the first land meanwhile.
  await startShift(page, url, 2);
  const away = await page.evaluate(() => {
    const { ui, store } = window.__dispatch;
    const id = store.getState().ships.find((x) => x.owned && x.status === 'idle').id;
    ui.selection = { type: 'ship', id };
    ui.sync();
    return id;
  });
  await pressEl(page, '[data-send]');
  const plaza = await dockPoint(page, 'clocktower-plaza');
  await press(page, plaza.x, plaza.y);
  await openFirstLoad(page);
  const start = await gridBox(page);
  const landed = await page.evaluate((id) => {
    const d = window.__dispatch;
    const status = () => d.store.getState().ships.find((x) => x.id === id).status;
    for (let i = 0; i < 240 && status() !== 'idle'; i++) d.tick(500);
    return status() === 'idle';
  }, away);
  assert(landed && (await page.$$('.ship-chip[data-ship]')).length === 2, 'the other ship should land and join the choices');
  const now = await gridBox(page);
  assert(now === start, `the hold moved from ${start} to ${now} when another ship landed`);
};
