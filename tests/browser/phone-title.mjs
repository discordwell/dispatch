// The title card on a short phone screen is never cut off: its top shows, and every shift card can
// be scrolled into view and pressed. Run with --mobile.
import { assert } from './lib.mjs';

export default async ({ page, url }) => {
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => localStorage.setItem('dispatch.progress.v1', JSON.stringify({ highestUnlocked: 5, best: {} })));
  await page.reload({ waitUntil: 'load' });
  const top = await page.evaluate(() => document.querySelector('.title-card').getBoundingClientRect().top);
  assert(top >= 0, `the title card starts ${Math.round(-top)} px above the screen`);
  const hidden = await page.evaluate(() => {
    const out = [];
    for (const card of document.querySelectorAll('.level-card')) {
      card.scrollIntoView({ block: 'nearest' });
      const r = card.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) out.push(card.dataset.level);
    }
    return out;
  });
  assert(hidden.length === 0, `shift cards that cannot be brought on screen: ${hidden}`);
};
