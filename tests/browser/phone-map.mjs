// On an upright phone the HUD fits the screen, the map spans its width, and a dock's board opens
// below the map without hiding the dock you pressed. Run with --mobile.
import { assert, dockPoint, press, startShift } from './lib.mjs';

export default async ({ page, url }) => {
  await startShift(page, url);
  const hud = await page.evaluate(() => {
    const r = document.querySelector('.hud').getBoundingClientRect();
    return { left: r.left, right: r.right, width: innerWidth };
  });
  assert(hud.left >= 0 && hud.right <= hud.width, `HUD spans ${Math.round(hud.left)}..${Math.round(hud.right)} on a ${hud.width} px screen`);
  const mapW = await page.evaluate(() => 765 * window.__dispatch.renderer.transform.scale);
  assert(mapW >= hud.width * 0.9, `map is ${Math.round(mapW)} px wide on a ${hud.width} px screen`);
  const dock = await page.evaluate(() => window.__dispatch.store.getState().requests.find((r) => r.status === 'active').originId);
  const p = await dockPoint(page, dock);
  await press(page, p.x, p.y);
  const top = await page.evaluate(() => document.querySelector('.panel.show')?.getBoundingClientRect().top ?? null);
  assert(top !== null, 'pressing a dock should open its board');
  assert(p.y < top, `the board (top ${Math.round(top)}) covers the dock pressed at y ${Math.round(p.y)}`);
};
