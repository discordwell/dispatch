// Tapping a manifest piece and then a hold cell puts the piece on that cell, on a touch screen
// as with a mouse. Run with --mobile for touch.
import { assert, cellPoint, openFirstLoad, placedCells, press, pressEl, startShift } from './lib.mjs';

export default async ({ page, url }) => {
  await startShift(page, url);
  await openFirstLoad(page);
  await pressEl(page, '.tray-piece');
  const target = await cellPoint(page, 2, 2);
  await press(page, target.x, target.y);
  const cells = await placedCells(page);
  assert(cells.includes('2,2'), `the tapped cell 2,2 should hold the piece; placed cells: [${cells}]`);
};
