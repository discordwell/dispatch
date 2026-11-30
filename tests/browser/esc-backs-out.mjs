// Esc backs out one step at a time: a carried piece goes back, then the hold closes, then the board;
// a Send-to-dock pick is called off, then the ship card closes. Run on a desk (it needs a keyboard).
import { assert, openFirstLoad, pressEl, startShift } from './lib.mjs';

const seen = (page, selector) => page.evaluate((s) => !!document.querySelector(s), selector);

async function esc(page, expect) {
  await page.keyboard.press('Escape');
  for (const [selector, open] of Object.entries(expect)) {
    assert((await seen(page, selector)) === open, `after Esc, ${selector} should be ${open ? 'open' : 'gone'}`);
  }
}

export default async ({ page, url }) => {
  await startShift(page, url);
  await openFirstLoad(page);
  await pressEl(page, '.tray-piece');
  assert(await seen(page, '.tray-piece.held'), 'pressing a manifest piece should take it up');
  await esc(page, { '.tray-piece.held': false, '.pack-overlay.show': true });
  await esc(page, { '.pack-overlay.show': false, '.panel.show': true });
  await esc(page, { '.panel.show': false });

  await page.evaluate(() => {
    const { ui, store } = window.__dispatch;
    ui.selection = { type: 'ship', id: store.getState().ships.find((x) => x.owned && x.status === 'idle').id };
    ui.sync();
  });
  await pressEl(page, '[data-send]');
  await esc(page, { '.reposition-banner.show': false, '.panel.show': true });
  await esc(page, { '.panel.show': false });
};
