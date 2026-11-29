import { describe, it, expect } from 'vitest';
import { layoutPlates, type PlateRequest } from '../src/render/plates';
import { getLevel } from '../src/data/levels';
import { getCity } from '../src/data/cities';
import { config } from '../src/config';
import type { Rect } from '../src/render/hitTest';

// Georgia semibold runs about 0.58 em a character; the plate adds 20 units of bezel.
const request = (id: string, hub: boolean): PlateRequest => {
  const c = getCity(id);
  return { id, x: c.x, y: c.y, r: hub ? 15 : 10, w: c.name.length * (hub ? 9.3 : 7.6) + 20, h: hub ? 22 : 19 };
};

const apart = (a: Rect, b: Rect) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

function levelPlates(level: number) {
  const ids = getLevel(level).cityIds;
  const docks = ids.map((id, i) => request(id, i === 0));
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

  for (let level = 1; level <= 5; level++) {
    it(`level ${level}: no plate touches another plate or another dock, and each stays inside the frame near its dock`, () => {
      const { docks, plates } = levelPlates(level);
      for (const d of docks) {
        const p = plates.get(d.id)!;
        expect(p.x).toBeGreaterThanOrEqual(14);
        expect(p.x + p.w).toBeLessThanOrEqual(config.MAP_W - 14);
        expect(p.y + p.h).toBeLessThanOrEqual(config.MAP_H - 14);
        expect(p.y - d.y, d.id).toBeLessThan(40); // still reads as this dock's label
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

  it('centres a plate under its dock when nothing is in the way', () => {
    const plates = layoutPlates([{ id: 'a', x: 300, y: 300, r: 10, w: 100, h: 19 }]);
    expect(plates.get('a')).toEqual({ x: 250, y: 317, w: 100, h: 19 });
  });
});
