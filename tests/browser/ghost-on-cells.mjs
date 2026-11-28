// A carried piece is drawn on exactly the hold cells it would land on, and the cell under the
// pointer is one of them. Desk check (mouse hover).
import { assert, cellPoint, openFirstLoad, pressEl, startShift } from './lib.mjs';

export default async ({ page, url }) => {
  await startShift(page, url);
  await openFirstLoad(page);
  await pressEl(page, '.tray-piece');
  for (const [cx, cy] of [[2, 2], [1, 3]]) {
    const p = await cellPoint(page, cx, cy);
    // off-centre inside the cell, the way a hand actually rests
    await page.mouse.move(p.x + 9, p.y - 11);
    const got = await page.evaluate(() => {
      const key = (r) => `${Math.round(r.left)},${Math.round(r.top)}`;
      const ghost = [...document.querySelectorAll('.ghost .piece-cell')].map((c) => key(c.getBoundingClientRect())).sort();
      const target = [...document.querySelectorAll('.pcell.ok, .pcell.bad')].map((c) => key(c.getBoundingClientRect())).sort();
      return { ghost, target };
    });
    assert(got.ghost.length > 0 && got.ghost.join(' ') === got.target.join(' '),
      `ghost cells [${got.ghost}] should sit on the landing cells [${got.target}]`);
    const cellBox = await page.evaluate(([x, y]) => {
      const g = document.querySelector('.pack-grid');
      const cols = getComputedStyle(g).gridTemplateColumns.split(' ').length;
      const r = g.querySelectorAll('.pcell')[y * cols + x].getBoundingClientRect();
      return `${Math.round(r.left)},${Math.round(r.top)}`;
    }, [cx, cy]);
    assert(got.target.includes(cellBox), `the cell under the pointer (${cx},${cy}) should be one the piece fills`);
  }
};
