import type { Airship, GameState } from '../core/types';

// Each owned airship's colour, by its place in the fleet; the first keeps the map's verdigris.
export const FLEET_LIVERY = ['#5fae9b', '#e0874a', '#cf7fd0', '#7fb2f0', '#efe0b0'] as const;
// Chartered hulls draw from their own few colours, picked by id so a hull keeps its colour all trip.
export const CHARTER_LIVERY = ['#b5d65a', '#ee9a8e', '#d9c27a'] as const;

/** The colour an airship's tail fin and route are drawn in. */
export function liveryOf(s: GameState, ship: Airship): string {
  if (ship.owned) {
    const i = s.ships.filter((sh) => sh.owned).indexOf(ship);
    return FLEET_LIVERY[Math.max(0, i) % FLEET_LIVERY.length]!;
  }
  let h = 0;
  for (const ch of ship.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CHARTER_LIVERY[h % CHARTER_LIVERY.length]!;
}
