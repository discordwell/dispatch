import type { City, CityId } from '../core/types';

/**
 * Every dock across the levels, in map units (765×600); a level takes a subset by LevelConfig.cityIds,
 * the first being the fleet's home. Each name evokes the district it sits in.
 */
export const CITIES: readonly City[] = [
  { id: 'loading-bay', name: 'Loading Bay', x: 370, y: 455 }, // the harbor docks — fleet home
  { id: 'clocktower-plaza', name: 'Clocktower Plaza', x: 370, y: 285 }, // central crossroads
  { id: 'tenement-junction', name: 'Tenement Junction', x: 150, y: 300 }, // the cramped slums quarter
  { id: 'market-cross', name: 'Market Cross', x: 105, y: 405 }, // the commercial market district
  { id: 'highgate-terrace', name: 'Highgate Terrace', x: 135, y: 50 }, // the posh Uptown district (top-left villas)
  { id: 'cog-junction', name: 'Cog Junction', x: 320, y: 115 },
  { id: 'garrison-keep', name: 'Garrison Keep', x: 560, y: 210 }, // Castle/Military District
  { id: 'sprocket-row', name: 'Sprocket Row', x: 645, y: 330 },
  { id: 'gearford-wall', name: 'Gearford Wall', x: 560, y: 440 },
  { id: 'brass-gate', name: 'Brass Gate', x: 710, y: 250 }, // east perimeter gate
  { id: 'aether-pier', name: 'Aether Pier', x: 490, y: 505 }, // harbor, east of the loading bay
  { id: 'tinkers-end', name: "Tinker's End", x: 55, y: 320 }, // far-west edge
] as const;

const BY_ID = new Map<CityId, City>(CITIES.map((c) => [c.id, c]));

export function getCity(id: CityId): City {
  const c = BY_ID.get(id);
  if (!c) throw new Error(`Unknown dock: ${id}`);
  return c;
}

export function cityExists(id: CityId): boolean {
  return BY_ID.has(id);
}
