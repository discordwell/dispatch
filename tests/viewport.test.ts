import { describe, it, expect } from 'vitest';
import { computeTransform, holdCellPx, holdLayoutFor, layoutFor, mapFrame, worldToScreen, screenToWorld, shipAnchor, type MapFrame } from '../src/render/viewport';

/** A frame `m` in from every edge of a w×h canvas, map centred: the desk's frame with m = 46. */
const box = (w: number, h: number, m = 46): MapFrame => ({ x: m, y: m, w: w - 2 * m, h: h - 2 * m, pinTop: false });
import { config } from '../src/config';
import type { Airship, GameState, LevelConfig, Vec2 } from '../src/core/types';

const cfg: LevelConfig = {
  index: 1,
  rank: '♠',
  name: 'test',
  durationMs: 600_000,
  threshold: 1000,
  shipSpeed: 48,
  cityIds: [],
  ownedShips: [],
  npc: { enabled: false, spawnDistance: 0 },
  spawn: {
    firstAtMs: 0,
    intervalMs: [1, 1],
    maxConcurrent: 1,
    expiryMs: [1, 1],
    itemsPerRequest: [1, 1],
    shapeTiers: [1],
    valuePerCell: [1, 1],
  },
  seed: 1,
};

function ship(over: Partial<Airship> = {}): Airship {
  return {
    id: 's',
    shipClass: 'Scout',
    owned: true,
    charterCost: 0,
    holdW: 4,
    holdH: 4,
    status: 'idle',
    locationId: 'a',
    pos: { x: 7, y: 7 },
    ...over,
  };
}

function state(ships: Airship[], cities = [{ id: 'a', name: 'A', x: 100, y: 100 }]): GameState {
  return {
    levelIndex: 1,
    config: cfg,
    clockMs: 0,
    earnings: 0,
    cities,
    ships,
    requests: [],
    npcOffers: [],
    nextNpcRefreshMs: 999_999,
    outcome: 'playing',
    seed: 1,
    seq: 0,
    events: [],
  };
}

describe('computeTransform', () => {
  it('scales by the limiting axis and centers the map within the margin', () => {
    // A canvas matching the map aspect ratio (765×600) plus a 46px margin on every side.
    const t = computeTransform(box(765 + 92, 600 + 92));
    expect(t.scale).toBeCloseTo(1); // both axes give exactly 1 → fits at native size
    // centered: equal letterbox on each side (here, just the margin)
    expect(t.ox).toBeCloseTo(46);
    expect(t.oy).toBeCloseTo(46);
  });

  it('letterboxes horizontally when the canvas is wider than the map aspect', () => {
    const t = computeTransform(box(4000, 600 + 92)); // very wide, height-limited
    expect(t.scale).toBeCloseTo((600 + 92 - 92) / config.MAP_H); // height is the binding constraint
    // map drawn narrower than the canvas → centered with a large horizontal offset
    expect(t.ox).toBeGreaterThan(t.oy);
    expect(t.ox).toBeCloseTo((4000 - config.MAP_W * t.scale) / 2);
  });

  it('letterboxes vertically when the canvas is taller than the map aspect', () => {
    const t = computeTransform(box(765 + 92, 4000)); // tall, width-limited
    expect(t.scale).toBeCloseTo((765 + 92 - 92) / config.MAP_W);
    expect(t.oy).toBeGreaterThan(t.ox);
  });

  it('stays finite and positive for a zero-size canvas (not yet laid out)', () => {
    const t = computeTransform(box(0, 0));
    expect(t.scale).toBeGreaterThan(0);
    expect(Number.isFinite(t.scale)).toBe(true);
    expect(Number.isFinite(t.ox)).toBe(true);
    expect(Number.isFinite(t.oy)).toBe(true);
  });
});

describe('worldToScreen / screenToWorld', () => {
  it('places the world origin and far corner at the transform edges', () => {
    const t = computeTransform(box(1200, 800));
    expect(worldToScreen({ x: 0, y: 0 }, t)).toEqual({ x: t.ox, y: t.oy });
    expect(worldToScreen({ x: config.MAP_W, y: config.MAP_H }, t)).toEqual({
      x: t.ox + config.MAP_W * t.scale,
      y: t.oy + config.MAP_H * t.scale,
    });
  });

  it('round-trips: screenToWorld inverts worldToScreen (the click→world contract)', () => {
    const transforms = [computeTransform(box(1200, 800)), computeTransform(box(4000, 500)), computeTransform(box(640, 1400))];
    const pts: Vec2[] = [
      { x: 0, y: 0 },
      { x: 370, y: 455 }, // a real dock coordinate
      { x: config.MAP_W, y: config.MAP_H },
      { x: -50, y: 999 }, // off-map clicks must still invert cleanly
    ];
    for (const t of transforms) {
      for (const p of pts) {
        const back = screenToWorld(worldToScreen(p, t), t);
        expect(back.x).toBeCloseTo(p.x);
        expect(back.y).toBeCloseTo(p.y);
      }
    }
  });
});

describe('shipAnchor', () => {
  it('uses the live position for flying and repositioning ships', () => {
    const s = state([ship({ status: 'flying', locationId: null, pos: { x: 222, y: 333 } })]);
    expect(shipAnchor(s, s.ships[0]!)).toEqual({ x: 222, y: 333 });

    const r = state([ship({ status: 'repositioning', locationId: null, pos: { x: 5, y: 6 } })]);
    expect(shipAnchor(r, r.ships[0]!)).toEqual({ x: 5, y: 6 });
  });

  it('hovers a lone docked ship centered just above its dock', () => {
    const s = state([ship({ status: 'idle', locationId: 'a' })]);
    expect(shipAnchor(s, s.ships[0]!)).toEqual({ x: 100, y: 100 - 34 });
  });

  // Regression: idle ships at one dock were spaced closer than a hull is long, so they overlapped.
  it('docks up to six ships at one dock with no two hulls touching', () => {
    const hull = (p: Vec2) => ({ l: p.x - 23, r: p.x + 17, t: p.y - 7, b: p.y + 11 });
    for (let n = 1; n <= 6; n++) {
      const ships = Array.from({ length: n }, (_, i) => ship({ id: `s${i}`, status: i === 0 ? 'loading' : 'idle' }));
      const s = state(ships, [{ id: 'a', name: 'A', x: 370, y: 455 }]);
      const boxes = ships.map((sh) => hull(shipAnchor(s, sh)));
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const [p, q] = [boxes[i]!, boxes[j]!];
          const apart = p.r < q.l || q.r < p.l || p.b < q.t || q.b < p.t;
          expect(apart, `${n} ships: ${i} and ${j}`).toBe(true);
        }
      }
    }
  });

  it('fans a row symmetrically about the dock, above it', () => {
    const [a, b, c] = [ship({ id: 's1' }), ship({ id: 's2' }), ship({ id: 's3' })];
    const s = state([a, b, c]);
    const xs = [a, b, c].map((sh) => shipAnchor(s, sh).x);
    expect(xs[1]).toBe(100);
    expect(xs[0]! + xs[2]!).toBe(200);
    for (const sh of [a, b, c]) expect(shipAnchor(s, sh).y).toBe(66);
  });

  it('keeps a crowd at an edge dock on the map', () => {
    const ships = [ship({ id: 's1' }), ship({ id: 's2' }), ship({ id: 's3' })];
    const west = state(ships, [{ id: 'a', name: 'A', x: 55, y: 320 }]);
    for (const sh of ships) expect(shipAnchor(west, sh).x - 23).toBeGreaterThanOrEqual(12);
    const east = state(ships, [{ id: 'a', name: 'A', x: 710, y: 250 }]);
    for (const sh of ships) expect(shipAnchor(east, sh).x + 17).toBeLessThanOrEqual(config.MAP_W - 12);
  });

  it('counts a loading ship as a sibling', () => {
    const idle = ship({ id: 's1', status: 'idle' });
    const loading = ship({ id: 's2', status: 'loading' });
    const s = state([idle, loading]);
    expect(shipAnchor(s, idle).x).toBeLessThan(100);
    expect(shipAnchor(s, loading).x).toBeGreaterThan(100);
  });

  it('falls back to the raw position when the docked ship has no known city', () => {
    const s = state([ship({ status: 'idle', locationId: 'ghost', pos: { x: 11, y: 12 } })]);
    expect(shipAnchor(s, s.ships[0]!)).toEqual({ x: 11, y: 12 });
  });
});

describe('mapFrame', () => {
  it('lays an upright phone map across the width under the HUD, leaving the lower half free', () => {
    const hud = { left: 6, bottom: 62 };
    const t = computeTransform(mapFrame(390, 844, hud));
    expect(config.MAP_W * t.scale).toBeGreaterThan(370); // the old centred frame gave 298 px
    expect(t.oy).toBeGreaterThan(hud.bottom);
    expect(t.oy + config.MAP_H * t.scale).toBeLessThan(844 / 2);
  });

  // Regression: on a desk the dock board covered the map's right edge, Brass Gate under it whenever a board was open.
  it("keeps a desk's board column clear of the map when the map loses little by it", () => {
    for (const [w, h] of [[1440, 900], [1280, 800], [1920, 1080], [1366, 768], [1180, 820]] as const) {
      const centred = computeTransform(box(w, h));
      const t = computeTransform(mapFrame(w, h, { left: 0, bottom: 80 }));
      expect(t.ox + config.MAP_W * t.scale, `${w}x${h}`).toBeLessThanOrEqual(w - 18 - 332 - 12);
      expect(t.scale).toBeGreaterThanOrEqual(0.8 * centred.scale);
      expect(t.ox).toBeGreaterThanOrEqual(46);
    }
  });

  // Regression: a tablet held upright got the desk layout, and an open board covered 5 of its 12 docks.
  it('leaves room for the board sheet under the map of a tablet held upright', () => {
    for (const [w, h] of [[768, 1024], [834, 1194], [1024, 1366], [700, 760]] as const) {
      const hud = { left: 6, bottom: 62 };
      const t = computeTransform(mapFrame(w, h, hud));
      expect(h - (t.oy + config.MAP_H * t.scale), `${w}x${h}`).toBeGreaterThanOrEqual(240);
      expect(t.oy).toBeGreaterThan(hud.bottom);
    }
  });

  // Regression: a 620x560 window got the desk layout, and an open board covered 7 of its 12 docks.
  it('puts the board column beside a full-height map in a window too narrow for the desk column', () => {
    for (const [w, h] of [[620, 560], [700, 520], [800, 600], [1024, 768]] as const) {
      const side = Math.min(360, Math.max(250, 0.4 * w)); // --side-w in hud.css
      const hud = { left: w - 6 - side, bottom: 70 };
      const t = computeTransform(mapFrame(w, h, hud));
      expect(t.ox + config.MAP_W * t.scale, `${w}x${h}`).toBeLessThanOrEqual(hud.left - 6);
      expect(config.MAP_W * t.scale).toBeGreaterThan(0.95 * (hud.left - 12)); // the whole width left of it
    }
  });

  // Regression: a phone on its side got the desk frame, a 298 px tall map under the HUD and the board.
  it('gives a phone on its side the full height beside the HUD column', () => {
    for (const [w, h, side] of [[844, 390, 338], [932, 430, 360], [667, 375, 267], [740, 360, 296]] as const) {
      const hud = { left: w - 6 - side, bottom: 62 };
      const t = computeTransform(mapFrame(w, h, hud));
      expect(t.ox, `${w}x${h}`).toBeGreaterThanOrEqual(6);
      expect(t.ox + config.MAP_W * t.scale).toBeLessThanOrEqual(hud.left - 6);
      expect(t.oy).toBeGreaterThanOrEqual(6);
      expect(t.oy + config.MAP_H * t.scale).toBeLessThanOrEqual(h - 6);
      expect(config.MAP_W * t.scale).toBeGreaterThan(0.5 * (w - side)); // most of the space left of the column
    }
  });
});

describe('layoutFor', () => {
  it('tells an upright phone, a phone on its side and a desk apart', () => {
    expect(layoutFor(390, 844)).toBe('upright');
    expect(layoutFor(844, 390)).toBe('sideways');
    expect(layoutFor(667, 375)).toBe('sideways');
    expect(layoutFor(1440, 900)).toBe('desk');
    expect(layoutFor(1366, 768)).toBe('desk');
  });

  it('lays a window too narrow for the desk board column out like a phone of its shape', () => {
    expect(layoutFor(620, 560)).toBe('sideways');
    expect(layoutFor(1024, 768)).toBe('sideways');
    expect(layoutFor(768, 1024)).toBe('upright');
    expect(layoutFor(1180, 820)).toBe('desk'); // keeps the column at four fifths of the map's size
  });

  it("keeps the hold screen's layout to the screen's shape", () => {
    expect(holdLayoutFor(390, 844)).toBe('upright');
    expect(holdLayoutFor(844, 390)).toBe('sideways');
    expect(holdLayoutFor(620, 560)).toBe('desk');
    expect(holdLayoutFor(768, 1024)).toBe('desk');
  });
});

describe('holdCellPx', () => {
  const hulls = [[4, 4], [5, 6], [6, 8]] as const;
  it('keeps desk cells at full size', () => {
    for (const [w, h] of hulls) expect(holdCellPx(1440, 900, w, h)).toBe(40);
    for (const [w, h] of hulls) expect(holdCellPx(1366, 768, w, h)).toBe(40);
  });

  // Regression: in a 620x560 window the Leviathan's hold ran 56 px past its frame (measured: 270 px left for 8 rows).
  it('shrinks desk cells until the tallest hold fits a short window', () => {
    expect(8 * holdCellPx(620, 560, 6, 8)).toBeLessThanOrEqual(270);
    expect(holdCellPx(620, 560, 6, 8)).toBeGreaterThanOrEqual(28);
  });

  it("fits every hull on a phone on its side, cells still a finger's size", () => {
    for (const [vw, vh] of [[844, 390], [932, 430], [667, 375], [740, 360], [915, 412]] as const) {
      for (const [w, h] of hulls) {
        const cell = holdCellPx(vw, vh, w, h);
        expect(cell, `${vw}x${vh} ${w}x${h}`).toBeGreaterThanOrEqual(28);
        expect(h * cell + 130).toBeLessThanOrEqual(vh);
      }
    }
  });

  // Regression: a hired Leviathan's readout (Hire, Net) ran onto a third line and under the frame's edge
  // (measured at 667x375: 146 px of the height go to everything but the hold's rows).
  it("fits a hired hull's longer readout on a phone on its side", () => {
    for (const [vw, vh] of [[844, 390], [932, 430], [667, 375], [915, 412]] as const) {
      expect(8 * holdCellPx(vw, vh, 6, 8, true), `${vw}x${vh}`).toBeLessThanOrEqual(vh - 146);
      expect(holdCellPx(vw, vh, 6, 8, true)).toBeGreaterThanOrEqual(28);
    }
    expect(holdCellPx(844, 390, 6, 8)).toBe(32); // an own hull keeps its size
  });
});
