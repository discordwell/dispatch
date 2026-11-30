// Shared steps for the browser checks. Each check is a module whose default export takes
// { page, url } (a Playwright page and the game's address) and throws when the game misbehaves.

export function assert(ok, message) {
  if (!ok) throw new Error(`check failed: ${message}`);
}

/** Press or tap at a point, whichever the page's device does. */
export async function press(page, x, y) {
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

export async function pressEl(page, selector) {
  const box = await (await page.waitForSelector(selector, { state: 'visible' })).boundingBox();
  await press(page, box.x + box.width / 2, box.y + box.height / 2);
}

/** Fresh campaign, start a shift, and run the clock until the first order is posted. */
export async function startShift(page, url, level = 1) {
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate((l) => {
    localStorage.clear();
    localStorage.setItem('dispatch.progress.v1', JSON.stringify({ highestUnlocked: l, best: {} }));
  }, level);
  await page.reload({ waitUntil: 'load' });
  await pressEl(page, `[data-level="${level}"]`);
  await page.evaluate(() => {
    const d = window.__dispatch;
    while (!d.store.getState().requests.some((r) => r.status === 'active')) d.tick(500);
  });
}

/** Screen point of a dock on the map. */
export async function dockPoint(page, id) {
  return page.evaluate((cid) => {
    const d = window.__dispatch;
    const c = d.store.getState().cities.find((x) => x.id === cid);
    const t = d.renderer.transform;
    const r = document.querySelector('#map').getBoundingClientRect();
    return { x: r.left + c.x * t.scale + t.ox, y: r.top + c.y * t.scale + t.oy };
  }, id);
}

/** Open the hold at the first dock with an order, through the dock board's Load Cargo button. */
export async function openFirstLoad(page) {
  const dock = await page.evaluate(() => window.__dispatch.store.getState().requests.find((r) => r.status === 'active').originId);
  const p = await dockPoint(page, dock);
  await press(page, p.x, p.y);
  await pressEl(page, '[data-load]');
  await page.waitForSelector('.pack-overlay.show');
  return dock;
}

/** Centre of hold cell (x, y) on screen. */
export async function cellPoint(page, x, y) {
  return page.evaluate(([cx, cy]) => {
    const g = document.querySelector('.pack-grid');
    const cells = g.querySelectorAll('.pcell');
    const cols = getComputedStyle(g).gridTemplateColumns.split(' ').length;
    const r = cells[cy * cols + cx].getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, [x, y]);
}

/** Hold cells covered by placed pieces, as "x,y" strings. */
export async function placedCells(page) {
  return page.evaluate(() => {
    const g = document.querySelector('.pack-grid');
    const gr = g.getBoundingClientRect();
    const out = [];
    for (const c of document.querySelectorAll('.pieces-layer .piece-cell')) {
      const r = c.getBoundingClientRect();
      out.push(`${Math.floor((r.left + r.width / 2 - gr.left - g.clientLeft) / r.width)},${Math.floor((r.top + r.height / 2 - gr.top - g.clientTop) / r.height)}`);
    }
    return out.sort();
  });
}

/** Docks whose centre is covered by something other than the map, or is off the screen. */
export async function hiddenDocks(page) {
  const ids = await page.evaluate(() => window.__dispatch.store.getState().cities.map((c) => c.id));
  const out = [];
  for (const id of ids) {
    const p = await dockPoint(page, id);
    const top = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return el ? el.id || el.className || el.tagName : 'nothing';
    }, [p.x, p.y]);
    if (top !== 'map') out.push(`${id} (under ${top})`);
  }
  return out;
}

/** Takes up the first manifest piece and puts it on the first hold cell that takes it; false when none does. */
export async function placeOne(page) {
  const piece = await page.$('.tray-piece:not(.held)');
  if (!piece) return false;
  const b = await piece.boundingBox();
  await press(page, b.x + b.width / 2, b.y + b.height / 2);
  const spot = await page.evaluate(() => {
    const ov = window.__dispatch.ui.overlay;
    for (const c of document.querySelectorAll('.pcell')) {
      const r = c.getBoundingClientRect();
      ov.pointer = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      const o = ov.heldOrigin();
      if (o && ov.heldValidAt(o)) return ov.pointer;
    }
    return null;
  });
  if (!spot) return false;
  await press(page, spot.x, spot.y);
  return true;
}
