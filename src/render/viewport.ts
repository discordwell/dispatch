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

/**
 * Where a ship is drawn (and hit-tested). Flying ships use their live position;
 * idle/loading ships hover just above their city, fanned out if several share it.
 */
export function shipAnchor(s: GameState, ship: Airship): Vec2 {
  if (ship.status === 'flying' || ship.status === 'repositioning') return ship.pos;
  const city = s.cities.find((c) => c.id === ship.locationId);
  if (!city) return ship.pos;
  const siblings = s.ships.filter(
    (o) =>
      (o.status === 'idle' || o.status === 'loading') && o.locationId === ship.locationId,
  );
  const i = Math.max(0, siblings.indexOf(ship));
  const n = siblings.length;
  const spread = 30;
  return { x: city.x + (i - (n - 1) / 2) * spread, y: city.y - 34 };
}
