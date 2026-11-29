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
const GAP = 4;
// A dock's badge sits up and to the right of its disc; this square covers disc and badge.
const BADGE = 13;
// A plate slides at most this far to clear something, and always keeps this much of itself either side of its dock.
const MAX_SLIDE = 30;
const SPAN = 10;

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;
}

function dockBox(d: PlateRequest): Rect {
  return { x: d.x - d.r - 2, y: d.y - d.r - BADGE, w: 2 * d.r + 2 + BADGE, h: 2 * d.r + BADGE };
}

/**
 * Where each dock's nameplate goes: centred under its dock and inside the frame. A plate that would
 * cover a plate placed before it or another dock slides sideways when a small slide clears it and
 * the plate still spans its dock; otherwise it moves down past what it hit. Higher docks go first.
 */
export function layoutPlates(docks: readonly PlateRequest[]): Map<string, Rect> {
  const order = docks.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const placed = new Map<string, Rect>();
  for (const d of order) {
    const obstacles = [...placed.values(), ...docks.filter((o) => o.id !== d.id).map(dockBox)];
    const clear = (r: Rect) => !obstacles.some((o) => overlaps(r, o));
    const fits = (x: number) =>
      x >= FRAME && x + d.w <= config.MAP_W - FRAME && x <= d.x - SPAN && x + d.w >= d.x + SPAN;
    const rect: Rect = {
      x: Math.min(Math.max(d.x - d.w / 2, FRAME), config.MAP_W - FRAME - d.w),
      y: d.y + d.r + 7,
      w: d.w,
      h: d.h,
    };
    for (let guard = 0; guard < 24; guard++) {
      const hit = obstacles.find((o) => overlaps(rect, o));
      if (!hit) break;
      const slides = [hit.x + hit.w + GAP, hit.x - GAP - d.w]
        .filter((x) => fits(x) && Math.abs(x - rect.x) <= MAX_SLIDE && clear({ ...rect, x }))
        .sort((a, b) => Math.abs(a - rect.x) - Math.abs(b - rect.x));
      if (slides.length) rect.x = slides[0]!;
      else rect.y = hit.y + hit.h + GAP;
    }
    placed.set(d.id, rect);
  }
  return placed;
}
