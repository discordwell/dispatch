import { config } from '../config';
import type { Airship, GameState, Vec2 } from '../core/types';

export interface Transform {
  scale: number;
  ox: number;
  oy: number;
}

/** Widest upright screen laid out as a phone; the stylesheets' upright rules use the same breakpoint. */
export const PHONE_MAX_W = 640;
/** Tallest sideways screen laid out as a phone on its side; the stylesheets' landscape rules match it. */
export const SIDEWAYS_MAX_H = 500;

export type Layout = 'desk' | 'upright' | 'sideways';

/** Which of the three layouts a screen gets (the CSS media queries mirror this). */
export function layoutFor(cssW: number, cssH: number): Layout {
  if (cssW <= PHONE_MAX_W && cssH >= cssW) return 'upright';
  if (cssH <= SIDEWAYS_MAX_H && cssW > cssH) return 'sideways';
  return 'desk';
}

/** Where the map may sit on screen (CSS px); it hugs the box's top when `pinTop`, else centres in it. */
export interface MapFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  pinTop: boolean;
}

/** Where the HUD is on screen: an upright phone's map sits under it, a sideways phone's beside it. */
export interface HudBox {
  left: number;
  bottom: number;
}

// The desk's dock board and ship card: 332 px wide, 18 px in from the right (panels.css), and a gap.
const DESK_PANEL_PX = 18 + 332 + 14;
// A desk map gives up at most this much of its size to keep the board's column clear.
const DESK_KEEP = 0.8;

/**
 * An upright phone gets the map across its whole width just under the HUD, so the dock board can
 * open below it as a sheet; a phone on its side gets the full height left of the HUD's column, which
 * the board opens in. A desk keeps the board's column clear when the map keeps four fifths of its size
 * there (a hidden dock costs more than a smaller map), else centres the map with the desk margin.
 */
export function mapFrame(cssW: number, cssH: number, hud: HudBox): MapFrame {
  switch (layoutFor(cssW, cssH)) {
    case 'upright':
      return { x: 6, y: hud.bottom + 6, w: cssW - 12, h: cssH - hud.bottom - 12, pinTop: true };
    case 'sideways':
      return { x: 6, y: 6, w: hud.left - 12, h: cssH - 12, pinTop: false };
    case 'desk': {
      const full = { x: 46, y: 46, w: cssW - 92, h: cssH - 92, pinTop: false };
      const beside = { ...full, w: cssW - 46 - DESK_PANEL_PX };
      return fitScale(beside) >= DESK_KEEP * fitScale(full) ? beside : full;
    }
  }
}

function fitScale(f: MapFrame): number {
  return Math.min(Math.max(1, f.w) / config.MAP_W, Math.max(1, f.h) / config.MAP_H);
}

/** Fit the MAP_W×MAP_H world into its frame (letterboxed, centred unless the frame pins it to the top). */
export function computeTransform(f: MapFrame): Transform {
  const scale = fitScale(f);
  return {
    scale,
    ox: f.x + (f.w - config.MAP_W * scale) / 2,
    oy: f.pinTop ? f.y : f.y + (f.h - config.MAP_H * scale) / 2,
  };
}

// A hold cell's side (CSS px): full size on a desk, shrunk on a phone until the hold and its controls fit.
const CELL_PX = 40;
const MIN_CELL_PX = 28;
// Height an upright phone's hold screen spends on everything but the hold (header, readout, manifest strip, buttons).
const UPRIGHT_CHROME_PX = 380;
// Height a sideways phone's hold screen spends on its header, readout and margins; the buttons sit beside the hold.
const SIDEWAYS_CHROME_PX = 130;

export function holdCellPx(viewW: number, viewH: number, holdW: number, holdH: number): number {
  const layout = layoutFor(viewW, viewH);
  if (layout === 'desk') return CELL_PX;
  const fit =
    layout === 'upright'
      ? Math.min(Math.floor((viewH - UPRIGHT_CHROME_PX) / holdH), Math.floor((viewW - 48) / holdW))
      : Math.min(Math.floor((viewH - SIDEWAYS_CHROME_PX) / holdH), Math.floor((viewW * 0.4) / holdW));
  return Math.max(MIN_CELL_PX, Math.min(CELL_PX, fit));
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
