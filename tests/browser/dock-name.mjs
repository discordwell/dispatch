// Pressing a dock's name on the map opens that dock's board, not only pressing its brass dot.
import { assert, dockPoint, press, startShift } from './lib.mjs';

export default async ({ page, url }) => {
  await startShift(page, url);
  const dock = await page.evaluate(() => window.__dispatch.store.getState().requests.find((r) => r.status === 'active').originId);
  const p = await dockPoint(page, dock);
  const scale = await page.evaluate(() => window.__dispatch.renderer.transform.scale);
  // on the nameplate under the dot, toward the right end of the name
  await press(page, p.x + 40 * scale, p.y + 26 * scale);
  const title = await page.evaluate(() => document.querySelector('.panel.show .panel-title')?.textContent ?? null);
  const name = await page.evaluate((id) => window.__dispatch.store.getState().cities.find((c) => c.id === id).name, dock);
  assert(title === name, `pressing ${name}'s nameplate should open its board; board shown: ${title}`);
};
