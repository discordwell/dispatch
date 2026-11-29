import { config } from '../config';
import type { Rect } from './hitTest';
import { badgeCentre } from './paint';

/** A dock to label: its centre and radius (map units) and the size its nameplate needs. */
export interface PlateRequest {
  id: string;
  x: number;
  y: number;
  r: number;
  w: number;
  h: number;
  /** The radius of its order badge (map units); 9 at desk size. */
  badge?: number;
}

// The brass frame's inner edge, and the clear space kept between two plates.
const FRAME = 14;
const GAP = 4;
// A plate slides at most this share of its width to clear something, and always keeps this much of itself
// either side of its dock.
const MAX_SLIDE = 0.35;
const SPAN = 10;

interface Box extends Rect {
  gap: number;
}

function overlaps(a: Rect, b: Box): boolean {
  const g = b.gap;
  return a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
}

/** What a plate must not cover at another dock: its disc and the order badge up and to its right. */
function dockBoxes(d: PlateRequest): Box[] {
  const br = d.badge ?? 9;
  const b = badgeCentre(d.x, d.y, d.r, br);
  return [
    { x: d.x - d.r, y: d.y - d.r, w: 2 * d.r, h: 2 * d.r, gap: 2 },
    { x: b.x - br, y: b.y - br, w: 2 * br, h: 2 * br, gap: 0 },
  ];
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
    const obstacles: Box[] = [
      ...[...placed.values()].map((r) => ({ ...r, gap: GAP })),
      ...docks.filter((o) => o.id !== d.id).flatMap(dockBoxes),
    ];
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
        .filter((x) => fits(x) && Math.abs(x - rect.x) <= MAX_SLIDE * d.w && clear({ ...rect, x }))
        .sort((a, b) => Math.abs(a - rect.x) - Math.abs(b - rect.x));
      if (slides.length) rect.x = slides[0]!;
      else rect.y = hit.y + hit.h + hit.gap;
    }
    placed.set(d.id, rect);
  }
  return placed;
}
