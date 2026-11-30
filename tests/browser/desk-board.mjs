// With a board open on the busiest shift, every dock can still be seen and pressed. Run on desks
// (1440x900, and the narrow 1024x768 and 620x560) and on a tablet held upright (768x1024).
import { assert, dockPoint, hiddenDocks, press, startShift } from './lib.mjs';

export default async ({ page, url }) => {
  await startShift(page, url, 5);
  const dock = await page.evaluate(() => window.__dispatch.store.getState().requests.find((r) => r.status === 'active').originId);
  const p = await dockPoint(page, dock);
  await press(page, p.x, p.y);
  assert(await page.$('.panel.show'), 'pressing a dock should open its board');
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const hidden = await hiddenDocks(page);
  assert(hidden.length === 0, `with a board open on a ${w}x${h} desk, docks hidden: ${hidden.join(', ')}`);
};
