import { describe, it, expect } from 'vitest';
import { layoutPlates, type PlateRequest } from '../src/render/plates';
import { getLevel } from '../src/data/levels';
import { getCity } from '../src/data/cities';
import { config } from '../src/config';
import { MIN_BADGE_TEXT_PX, MIN_PLATE_TEXT_PX, badgeCentre, badgeSize, plateTextSize } from '../src/render/paint';
import type { Rect } from '../src/render/hitTest';

// Georgia semibold runs about 0.58 em a character; the bezel adds 20 units at desk size and grows with the text.
const request = (id: string, hub: boolean, scale = 1.35): PlateRequest => {
  const c = getCity(id);
  const px = plateTextSize(hub, scale);
  const k = px / (hub ? 16 : 13);
  return { id, x: c.x, y: c.y, r: hub ? 15 : 10, w: c.name.length * 0.58 * px + 20 * k, h: (hub ? 22 : 19) * k };
};

const apart = (a: Rect, b: Rect) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

// A 390 px upright phone draws the map at about half size; a desk at about 1.35.
const PHONE = 0.494;

function levelPlates(level: number, scale = 1.35) {
  const ids = getLevel(level).cityIds;
  const docks = ids.map((id, i) => request(id, i === 0, scale));
  return { docks, plates: layoutPlates(docks) };
}

describe('dock nameplates', () => {
  // Regression: Tinker's End's plate sat on Tenement Junction's and hung over the frame.
  it("keeps Tinker's End and Tenement Junction apart, inside the frame", () => {
    const { plates } = levelPlates(5);
    const tinker = plates.get('tinkers-end')!;
    expect(apart(tinker, plates.get('tenement-junction')!)).toBe(true);
    expect(tinker.x).toBeGreaterThanOrEqual(14);
  });

  for (const [where, scale] of [['desk', 1.35], ['phone', PHONE]] as const) for (let level = 1; level <= 5; level++) {
    it(`level ${level} on a ${where}: no plate touches another plate or another dock, and each stays inside the frame near its dock`, () => {
      const { docks, plates } = levelPlates(level, scale);
      for (const d of docks) {
        const p = plates.get(d.id)!;
        expect(p.x).toBeGreaterThanOrEqual(14);
        expect(p.x + p.w).toBeLessThanOrEqual(config.MAP_W - 14);
        expect(p.y + p.h).toBeLessThanOrEqual(config.MAP_H - 14);
        expect(p.y - d.y, d.id).toBeLessThan(d.r + 7 + 2.2 * p.h); // still reads as this dock's label
        expect(p.x).toBeLessThan(d.x); // and spans the dock horizontally
        expect(p.x + p.w).toBeGreaterThan(d.x);
        for (const o of docks) {
          if (o === d) continue;
          expect(apart(p, plates.get(o.id)!), `${d.id} vs ${o.id}`).toBe(true);
          const disc = { x: o.x - o.r, y: o.y - o.r, w: 2 * o.r, h: 2 * o.r };
          expect(apart(p, disc), `${d.id} over ${o.id}`).toBe(true);
        }
      }
    });
  }

  // Regression: on a phone the names were drawn at desk map size, 6 px on screen.
  it("draws a dock's name at a legible size on a phone and at its own size on a desk", () => {
    expect(plateTextSize(false, PHONE) * PHONE).toBeGreaterThanOrEqual(MIN_PLATE_TEXT_PX);
    expect(plateTextSize(true, PHONE) * PHONE).toBeGreaterThanOrEqual(MIN_PLATE_TEXT_PX);
    expect(plateTextSize(false, 1.35)).toBe(13);
    expect(plateTextSize(true, 1.35)).toBe(16);
  });

  it('centres a plate under its dock when nothing is in the way', () => {
    const plates = layoutPlates([{ id: 'a', x: 300, y: 300, r: 10, w: 100, h: 19 }]);
    expect(plates.get('a')).toEqual({ x: 250, y: 317, w: 100, h: 19 });
  });
});

describe('dock order badges', () => {
  // Regression: on an upright phone the order count was drawn at about 6 px.
  it('draws the order count at a readable size on a phone and at desk size on a desk', () => {
    expect(badgeSize(PHONE).text * PHONE).toBeGreaterThanOrEqual(MIN_BADGE_TEXT_PX - 1e-9);
    expect(badgeSize(1.35)).toEqual(badgeSize(1));
  });

  it('keeps every phone plate off every larger badge', () => {
    for (let level = 1; level <= 5; level++) {
      const ids = getLevel(level).cityIds;
      const br = badgeSize(PHONE).r;
      const docks = ids.map((id, i) => ({ ...request(id, i === 0, PHONE), badge: br }));
      const plates = layoutPlates(docks);
      for (const d of docks) {
        const b = badgeCentre(d.x, d.y, d.r, br);
        const box = { x: b.x - br, y: b.y - br, w: 2 * br, h: 2 * br };
        for (const o of docks) if (o.id !== d.id) expect(apart(plates.get(o.id)!, box), `${o.id} over ${d.id}'s badge, level ${level}`).toBe(true);
      }
    }
  });
});
