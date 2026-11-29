import { config } from '../config';
import type { Rect } from './hitTest';

/** A dock to label: its centre and radius (map units) and the size its nameplate needs. */
export interface PlateRequest {
  id: string;
  x: number;
  y: number;
  r: number;
  w: number;
  h: number;
}

// The brass frame's inner edge, and the clear space kept between a plate and whatever it would touch.
const FRAME = 14;
const GAP = 3;
// A dock's badge sits up and to the right of its disc; this square covers disc and badge.
const BADGE = 13;

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
}

function dockBox(d: PlateRequest): Rect {
  return { x: d.x - d.r - 2, y: d.y - d.r - BADGE, w: 2 * d.r + 2 + BADGE, h: 2 * d.r + BADGE };
}

/**
 * Where each dock's nameplate goes: centred under its dock and inside the frame, then pushed
 * down past any plate above it or any other dock it would cover. Higher docks are placed first.
 */
export function layoutPlates(docks: readonly PlateRequest[]): Map<string, Rect> {
  const order = docks.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const placed = new Map<string, Rect>();
  const obstacles = (self: PlateRequest): Rect[] => [
    ...placed.values(),
    ...docks.filter((d) => d.id !== self.id).map(dockBox),
  ];
  for (const d of order) {
    const rect: Rect = {
      x: Math.min(Math.max(d.x - d.w / 2, FRAME), config.MAP_W - FRAME - d.w),
      y: d.y + d.r + 7,
      w: d.w,
      h: d.h,
    };
    for (let guard = 0; guard < 24; guard++) {
      const hit = obstacles(d).find((o) => overlaps(rect, o));
      if (!hit) break;
      rect.y = hit.y + hit.h + GAP;
    }
    placed.set(d.id, rect);
  }
  return placed;
}
