import type { GameState, Vec2 } from '../core/types';
import { shipAnchor } from './viewport';

export interface Pick {
  type: 'city' | 'ship';
  id: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PickOpts {
  /** Least pick radius in map units: on a small map a finger needs more than the drawn size. */
  reach?: number;
  /** Each dock's nameplate as drawn, in map units: pressing the name picks the dock. */
  plates?: ReadonlyMap<string, Rect>;
}

const SHIP_R = 16;
const CITY_R = 26;

/**
 * What a press at a world-space point means. A ship drawn there wins (ships are painted on top,
 * the last one topmost), then a dock's nameplate, then the nearest ship or dock within reach.
 */
export function pickAt(s: GameState, world: Vec2, opts: PickOpts = {}): Pick | null {
  for (let i = s.ships.length - 1; i >= 0; i--) {
    const ship = s.ships[i]!;
    const a = shipAnchor(s, ship);
    if (Math.hypot(a.x - world.x, a.y - world.y) <= SHIP_R) return { type: 'ship', id: ship.id };
  }
  for (let i = s.cities.length - 1; i >= 0; i--) {
    const r = opts.plates?.get(s.cities[i]!.id);
    if (r && world.x >= r.x && world.x <= r.x + r.w && world.y >= r.y && world.y <= r.y + r.h) {
      return { type: 'city', id: s.cities[i]!.id };
    }
  }
  const reach = opts.reach ?? 0;
  let best: Pick | null = null;
  let bestD = Infinity;
  for (let i = s.ships.length - 1; i >= 0; i--) {
    const a = shipAnchor(s, s.ships[i]!);
    const d = Math.hypot(a.x - world.x, a.y - world.y);
    if (d <= Math.max(SHIP_R, reach) && d < bestD) {
      bestD = d;
      best = { type: 'ship', id: s.ships[i]!.id };
    }
  }
  for (const c of s.cities) {
    const d = Math.hypot(c.x - world.x, c.y - world.y);
    if (d <= Math.max(CITY_R, reach) && d < bestD) {
      bestD = d;
      best = { type: 'city', id: c.id };
    }
  }
  return best;
}
