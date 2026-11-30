// A person's press on the ship card's Send to dock (held as long as a hand holds it), then on a dock,
// sends the idle ship there; the banner asking for a dock hides no dock, plate or the mute button.
// Run on a desk and on a phone.
import { assert, dockPoint, startShift } from './lib.mjs';

/** Press and release at a point the way a hand does, a beat apart. */
async function slowPress(page, x, y) {
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(150);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
  }
}

/** Docks whose centre or nameplate the banner covers, and whether it covers the mute button. */
async function underBanner(page) {
  return page.evaluate(() => {
    const d = window.__dispatch, t = d.renderer.transform;
    const m = document.querySelector('#map').getBoundingClientRect();
    const b = document.querySelector('.reposition-banner').getBoundingClientRect();
    const meets = (r) => r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom;
    const at = (x, y, w = 0, h = 0) => ({ left: m.left + x * t.scale + t.ox, top: m.top + y * t.scale + t.oy, right: m.left + (x + w) * t.scale + t.ox, bottom: m.top + (y + h) * t.scale + t.oy });
    const docks = d.store.getState().cities.filter((c) => {
      const p = d.renderer.plates.get(c.id);
      return meets(at(c.x, c.y)) || (p && meets(at(p.x, p.y, p.w, p.h)));
    });
    return { docks: docks.map((c) => c.id), mute: meets(document.querySelector('.mute-btn').getBoundingClientRect()) };
  });
}

export default async ({ page, url }) => {
  await startShift(page, url);
  const ship = await page.evaluate(() => {
    const d = window.__dispatch, s = d.store.getState(), t = d.renderer.transform;
    const sh = s.ships.find((x) => x.owned && x.status === 'idle');
    const c = s.cities.find((x) => x.id === sh.locationId);
    // a lone docked ship hovers 34 map units above its dock
    return { id: sh.id, x: c.x * t.scale + t.ox, y: (c.y - 34) * t.scale + t.oy };
  });
  await slowPress(page, ship.x, ship.y);
  let send = null;
  for (let i = 0; i < 20 && !send; i++) send = await (await page.waitForSelector('[data-send]', { state: 'visible' })).boundingBox();
  await slowPress(page, send.x + send.width / 2, send.y + send.height / 2);
  assert(await page.$('.reposition-banner.show'), 'pressing Send to dock should ask for a dock');
  const under = await underBanner(page);
  assert(under.docks.length === 0 && !under.mute, `the banner covers ${[...under.docks, ...(under.mute ? ['the mute button'] : [])].join(', ')}`);
  // the dock nearest the top of the map, where the banner once sat on an upright phone
  const p = await dockPoint(page, 'highgate-terrace');
  await slowPress(page, p.x, p.y);
  const status = await page.evaluate((id) => window.__dispatch.store.getState().ships.find((x) => x.id === id).status, ship.id);
  assert(status === 'repositioning', `the ship should head for Highgate Terrace, but it is ${status}`);
};
