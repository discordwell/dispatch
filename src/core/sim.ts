import { config } from '../config';
import { SHIP_CLASSES } from '../data/ships';
import { polylinePosition, routePolyline, routeProgress } from './geometry';
import { makeRng, pick, randInt, type Rng } from './rng';
import type { Airship, City, GameState, NpcOffer } from './types';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Seeded Fisher–Yates copy (deterministic). */
function shuffled<T>(rng: Rng, arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i);
    const tmp = a[i]!;
    a[i] = a[j]!;
    a[j] = tmp;
  }
  return a;
}

// Map units a hire blimp keeps from any other dock or blimp.
const OFFER_CLEARANCE = 48;

/** The first few docks to receive orders, in posting order: where the market waits before any order is live. */
function firstToPost(s: GameState): City[] {
  const ids: string[] = [];
  const upcoming = s.requests.filter((r) => r.status === 'scheduled').sort((a, b) => a.spawnAtMs - b.spawnAtMs);
  for (const r of upcoming) {
    if (!ids.includes(r.originId)) ids.push(r.originId);
    if (ids.length === config.NPC_MARKET_DOCKS) break;
  }
  return ids.map((id) => s.cities.find((c) => c.id === id)).filter((c): c is City => Boolean(c));
}

/**
 * Regenerate the charter market. A few docks with demand each host a random, distinct subset
 * of hull sizes (so you choose, but can't always get the size you want), hovering off the dock,
 * each at its fixed hire cost. Deterministic per time-bucket; the bucket is long
 * (NPC_OFFER_REFRESH_MS), so a contract lingers until hired or the market rotates.
 */
export function refreshNpcOffers(s: GameState): void {
  if (!s.config.npc.enabled) {
    s.npcOffers = [];
    return;
  }
  const bucket = Math.floor(s.clockMs / config.NPC_OFFER_REFRESH_MS);
  const rng = makeRng((((s.seed ^ (bucket * 0x9e3779b1)) >>> 0) || 1) >>> 0);
  const withDemand = s.cities.filter((c) =>
    s.requests.some((r) => r.status === 'active' && r.originId === c.id),
  );
  const pool = withDemand.length ? withDemand : firstToPost(s);
  const classes = Object.values(SHIP_CLASSES);
  const d = s.config.npc.spawnDistance;
  const offers: NpcOffer[] = [];
  const usedDocks = new Set<string>();
  const dockCount = Math.min(config.NPC_MARKET_DOCKS, pool.length);
  for (let i = 0; i < dockCount; i++) {
    let city = pick(rng, pool);
    for (let g = 0; g < 8 && usedDocks.has(city.id); g++) city = pick(rng, pool);
    if (usedDocks.has(city.id)) continue;
    usedDocks.add(city.id);
    const nSizes = clamp(1 + randInt(rng, 0, config.NPC_MAX_SIZES_PER_DOCK - 1), 1, classes.length);
    const sizes = shuffled(rng, classes).slice(0, nSizes);
    sizes.forEach((cls, j) => {
      const dist = d + j * 26;
      // A hire blimp hovers clear of every other dock and blimp, so it never reads as a ship waiting there.
      let spawn = { x: city.x, y: city.y };
      for (let tries = 0; tries < 12; tries++) {
        const ang = rng() * Math.PI * 2;
        spawn = {
          x: clamp(city.x + Math.cos(ang) * dist, 40, config.MAP_W - 40),
          y: clamp(city.y + Math.sin(ang) * dist, 40, config.MAP_H - 40),
        };
        const clear =
          s.cities.every((c) => c.id === city.id || Math.hypot(c.x - spawn.x, c.y - spawn.y) >= OFFER_CLEARANCE) &&
          offers.every((o) => Math.hypot(o.spawn.x - spawn.x, o.spawn.y - spawn.y) >= OFFER_CLEARANCE);
        if (clear) break;
      }
      offers.push({
        id: `npc${bucket}_${i}_${cls.name}`,
        shipClass: cls.name,
        holdW: cls.holdW,
        holdH: cls.holdH,
        spawn,
        nearCityId: city.id,
        cost: cls.charterCost,
      });
    });
  }
  s.npcOffers = offers;
}

/**
 * Advance the simulation by `dtMs`. Pure and deterministic. The clock is clamped to
 * the shift duration, so a delivery only counts if it arrives on or before the
 * deadline — anything still in flight at the bell is lost. Crucially, this has no
 * concept of "a packing overlay is open": time always moves, which is the game's
 * central pressure.
 */
export function step(s: GameState, dtMs: number): void {
  if (s.outcome !== 'playing') return;

  const now = Math.min(s.clockMs + dtMs, s.config.durationMs);
  s.clockMs = now;

  // Request lifecycle. (assigned / delivered requests are immune to expiry.)
  for (const r of s.requests) {
    if (r.status === 'scheduled' && r.spawnAtMs <= now) {
      r.status = r.expiresAtMs <= now ? 'expired' : 'active';
    } else if (r.status === 'active' && r.expiresAtMs <= now) {
      r.status = 'expired';
      s.events.push({ type: 'expire', cityId: r.originId });
    }
  }

  // Refresh the charter roster on schedule.
  if (now >= s.nextNpcRefreshMs) {
    refreshNpcOffers(s);
    s.nextNpcRefreshMs += config.NPC_OFFER_REFRESH_MS;
  }

  // Move ships and resolve any stops reached this tick.
  for (const ship of s.ships) {
    const route = ship.route;
    if (!route || (ship.status !== 'flying' && ship.status !== 'repositioning')) continue;
    const t = routeProgress(route.departedAtMs, route.arriveAtMs, now);
    ship.pos = polylinePosition(routePolyline(route.from, route.stops), t);
    advanceStops(s, ship, now);
  }

  // Booked charters are one-delivery: once they finish (idle, no route), they depart.
  if (s.ships.some((sh) => !sh.owned && sh.status === 'idle' && !sh.route)) {
    s.ships = s.ships.filter((sh) => sh.owned || sh.status !== 'idle' || !!sh.route);
  }

  // Cap the transient event buffer in case the UI isn't draining (headless runs).
  if (s.events.length > 120) s.events.splice(0, s.events.length - 120);

  if (s.clockMs >= s.config.durationMs) {
    s.outcome = s.earnings >= s.config.threshold ? 'won' : 'lost';
  }
}

/**
 * Resolve every route stop reached since the last tick. A fast ship + large dt can pass
 * several stops at once, so we loop: at each stop, auto-unload the lots due there (credit
 * the payout, mark the request delivered, emit one deliver event), advancing a cursor that
 * never mutates the stop list (so the position calc keeps using the full polyline). When
 * the final stop is reached the ship idles there and the trip is cleared.
 */
function advanceStops(s: GameState, ship: Airship, now: number): void {
  const route = ship.route;
  if (!route) return;

  while (route.nextStopIndex < route.stops.length && route.stops[route.nextStopIndex]!.arriveAtMs <= now) {
    const stop = route.stops[route.nextStopIndex]!;
    route.nextStopIndex++;

    if (ship.hold) {
      let dropped = 0;
      for (const lot of ship.hold.lots) {
        if (lot.destId !== stop.cityId) continue;
        s.earnings += lot.payout;
        dropped += lot.payout;
        const req = s.requests.find((r) => r.id === lot.requestId);
        if (req) req.status = 'delivered';
      }
      ship.hold.lots = ship.hold.lots.filter((l) => l.destId !== stop.cityId);
      // suppress 0-payout events (e.g. the non-crediting pickup stop)
      if (dropped > 0) s.events.push({ type: 'deliver', cityId: stop.cityId, amount: dropped });
    }
  }

  if (route.nextStopIndex >= route.stops.length) {
    const last = route.stops[route.stops.length - 1];
    ship.status = 'idle';
    if (last) {
      ship.locationId = last.cityId;
      const city = s.cities.find((c) => c.id === last.cityId);
      ship.pos = city ? { x: city.x, y: city.y } : { x: last.pos.x, y: last.pos.y };
    }
    delete ship.route;
    delete ship.hold;
  }
}
