// On a phone held sideways the map takes the full height beside a column holding the HUD and,
// when a dock is pressed, its board: no dock sits under either. Run with --mobile at a sideways
// size such as 844x390 or 667x375 (phone-dispatch checks the hold screen at the same sizes).
import { assert, dockPoint, press, startShift } from './lib.mjs';

/** Docks whose centre is covered by something other than the map, or off the screen. */
async function hiddenDocks(page) {
  const ids = await page.evaluate(() => window.__dispatch.store.getState().cities.map((c) => c.id));
  const out = [];
  for (const id of ids) {
    const p = await dockPoint(page, id);
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id ?? 'nothing', [p.x, p.y]);
    if (top !== 'map') out.push(`${id} (${top})`);
  }
  return out;
}

export default async ({ page, url }) => {
  await startShift(page, url, 5);
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const mapH = await page.evaluate(() => 600 * window.__dispatch.renderer.transform.scale);
  assert(mapH >= 0.75 * h, `the map is ${Math.round(mapH)} px tall on a ${w}x${h} screen`);
  let hidden = await hiddenDocks(page);
  assert(hidden.length === 0, `docks hidden on a ${w}x${h} screen: ${hidden.join(', ')}`);
  const dock = await page.evaluate(() => window.__dispatch.store.getState().requests.find((r) => r.status === 'active').originId);
  const p = await dockPoint(page, dock);
  await press(page, p.x, p.y);
  const board = await page.evaluate(() => {
    const r = document.querySelector('.panel.show')?.getBoundingClientRect();
    const hud = document.querySelector('.hud').getBoundingClientRect();
    return r && { top: r.top, bottom: r.bottom, right: r.right, hudBottom: hud.bottom };
  });
  assert(board, 'pressing a dock should open its board');
  assert(board.top >= board.hudBottom && board.bottom <= h && board.right <= w, `the board sits at ${JSON.stringify(board)} on a ${w}x${h} screen`);
  hidden = await hiddenDocks(page);
  assert(hidden.length === 0, `with the board open, docks hidden: ${hidden.join(', ')}`);
};
