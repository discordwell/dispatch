// Dragging a piece from the manifest and letting go over the hold puts it under the pointer,
// with a mouse or a finger (run with --mobile for the finger).
import { assert, cellPoint, openFirstLoad, placedCells, startShift } from './lib.mjs';

async function drag(page, from, to) {
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const steps = 12;
  const at = (i) => ({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
  if (!touch) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(at(i).x, at(i).y);
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await send('touchStart', from);
  for (let i = 1; i <= steps; i++) await send('touchMove', at(i));
  await send('touchEnd');
  await cdp.detach();
}

export default async ({ page, url }) => {
  await startShift(page, url);
  await openFirstLoad(page);
  const chip = await (await page.$('.tray-piece')).boundingBox();
  const target = await cellPoint(page, 2, 3);
  await drag(page, { x: chip.x + chip.width / 2, y: chip.y + chip.height / 2 }, target);
  const cells = await placedCells(page);
  assert(cells.includes('2,3'), `the piece should land under the drop point 2,3; placed cells: [${cells}]`);
};
