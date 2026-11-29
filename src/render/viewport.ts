import { config } from '../config';
import type { Airship, GameState, Vec2 } from '../core/types';

export interface Transform {
  scale: number;
  ox: number;
  oy: number;
}

/** Where the map sits on screen: a margin on every side, or a fixed top edge instead of centring. */
export interface MapFrame {
  margin: number;
  top?: number;
}

/** Widest screen laid out as a phone; the same breakpoint as the stylesheets' phone rules. */
export const PHONE_MAX_W = 640;

/**
 * An upright phone gets the map across its whole width just under the HUD, so the dock board can
 * open below it as a sheet; anything else centres the map with the desk margin.
 */
export function mapFrame(cssW: number, cssH: number, hudBottom: number): MapFrame {
  if (cssW <= PHONE_MAX_W && cssH > cssW) return { margin: 6, top: hudBottom + 6 };
  return { margin: 46 };
}

/** Fit the MAP_W×MAP_H world into the canvas (letterboxed, centered unless `top` pins it). */
export function computeTransform(cssW: number, cssH: number, margin = 46, top?: number): Transform {
  const availW = Math.max(1, cssW - margin * 2);
  const availH = Math.max(1, cssH - (top ?? margin) - margin);
  const scale = Math.min(availW / config.MAP_W, availH / config.MAP_H);
  return {
    scale,
    ox: (cssW - config.MAP_W * scale) / 2,
    oy: top ?? (cssH - config.MAP_H * scale) / 2,
  };
}

export function worldToScreen(p: Vec2, t: Transform): Vec2 {
  return { x: p.x * t.scale + t.ox, y: p.y * t.scale + t.oy };
}

export function screenToWorld(p: Vec2, t: Transform): Vec2 {
  return { x: (p.x - t.ox) / t.scale, y: (p.y - t.oy) / t.scale };
}

// Docked ships hover in rows of three above their dock, spaced so no two hulls touch
// (a hull spans 23 map units behind its centre and 17 ahead, 7 above and 11 below).
const SLOT_DX = 46;
const SLOT_DY = 24;
const PER_ROW = 3;
const HOVER_Y = 34;
// How close to the map's side and top edges a docked hull's centre may sit (inside the brass frame).
const EDGE_X = 38;
const EDGE_Y = 18;

/** Offset from its dock of the i-th of n ships docked there. */
export function dockSlot(i: number, n: number): Vec2 {
  const row = Math.floor(i / PER_ROW);
  const inRow = Math.min(PER_ROW, n - row * PER_ROW);
  return { x: (i - row * PER_ROW - (inRow - 1) / 2) * SLOT_DX, y: -HOVER_Y - row * SLOT_DY };
}

/**
 * Where a ship is drawn (and hit-tested). Flying ships use their live position;
 * idle/loading ships hover just above their dock in slots, the group kept on the map.
 */
export function shipAnchor(s: GameState, ship: Airship): Vec2 {
  if (ship.status === 'flying' || ship.status === 'repositioning') return ship.pos;
  const city = s.cities.find((c) => c.id === ship.locationId);
  if (!city) return ship.pos;
  const siblings = s.ships.filter(
    (o) =>
      (o.status === 'idle' || o.status === 'loading') && o.locationId === ship.locationId,
  );
  const n = siblings.length;
  const slots = siblings.map((_, i) => dockSlot(i, n));
  const xs = slots.map((p) => city.x + p.x);
  const ys = slots.map((p) => city.y + p.y);
  const dx = Math.max(0, EDGE_X - Math.min(...xs)) - Math.max(0, Math.max(...xs) - (config.MAP_W - EDGE_X));
  const dy = Math.max(0, EDGE_Y - Math.min(...ys));
  const mine = slots[Math.max(0, siblings.indexOf(ship))]!;
  return { x: city.x + mine.x + dx, y: city.y + mine.y + dy };
}
