import { config } from '../config';
import type { Airship, GameState, Vec2 } from '../core/types';

export interface Transform {
  scale: number;
  ox: number;
  oy: number;
}

/** Widest upright screen whose hold screen lays out as a phone's (packing.css's upright rules match). */
export const PHONE_MAX_W = 640;
/** Tallest sideways screen whose hold screen lays out as a phone's (packing.css's landscape rules match). */
export const SIDEWAYS_MAX_H = 500;

export type Layout = 'desk' | 'upright' | 'sideways';

/**
 * Where the map, HUD and boards go (<html data-layout>, set in main.ts). Ruling 2026-11-29 (coordinator):
 * a window too narrow for the desk board's column lays out like a phone, as a board over docks costs more.
 */
export function layoutFor(cssW: number, cssH: number): Layout {
  if (cssH >= cssW) return deskKeepsColumn(cssW, cssH) ? 'desk' : 'upright';
  return cssH <= SIDEWAYS_MAX_H || !deskKeepsColumn(cssW, cssH) ? 'sideways' : 'desk';
}

/** How the hold screen fits: by the screen's shape alone, as packing.css's media queries have it. */
export function holdLayoutFor(cssW: number, cssH: number): Layout {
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
// The least an upright layout leaves under its map for the board's sheet (a heading, an order, the buttons).
const SHEET_MIN_PX = 240;

const deskFull = (cssW: number, cssH: number): MapFrame => ({ x: 46, y: 46, w: cssW - 92, h: cssH - 92, pinTop: false });
const deskBeside = (cssW: number, cssH: number): MapFrame => ({ ...deskFull(cssW, cssH), w: cssW - 46 - DESK_PANEL_PX });

function deskKeepsColumn(cssW: number, cssH: number): boolean {
  return fitScale(deskBeside(cssW, cssH)) >= DESK_KEEP * fitScale(deskFull(cssW, cssH));
}

/**
 * Upright: the map spans the width under the HUD and the board opens below it. Sideways: full height
 * beside the HUD's column, which the board opens in. Desk: beside the board's column.
 */
export function mapFrame(cssW: number, cssH: number, hud: HudBox): MapFrame {
  switch (layoutFor(cssW, cssH)) {
    case 'upright':
      return { x: 6, y: hud.bottom + 6, w: cssW - 12, h: cssH - hud.bottom - 18 - SHEET_MIN_PX, pinTop: true };
    case 'sideways':
      return { x: 6, y: 6, w: hud.left - 12, h: cssH - 12, pinTop: false };
    case 'desk':
      return deskBeside(cssW, cssH);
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

// A hold cell's side (CSS px): full size, shrunk on a short screen until the hold and its controls fit.
const CELL_PX = 40;
const MIN_CELL_PX = 28;
// Height a desk's hold frame (94vh) spends on everything but the hold: a row of ship chips, a hired hull's
// three-line readout and, in a narrow window, a hint wrapped to three lines.
const DESK_CHROME_PX = 260;
// Height an upright phone's hold screen spends on everything but the hold (header, readout, manifest strip, buttons).
const UPRIGHT_CHROME_PX = 380;
// Height a sideways phone's hold screen spends on its header, readout and margins; the buttons sit beside the hold.
const SIDEWAYS_CHROME_PX = 130;
// A hired hull's readout adds Hire and Net, a third line under a sideways phone's hold.
const SIDEWAYS_HIRED_PX = 17;

export function holdCellPx(viewW: number, viewH: number, holdW: number, holdH: number, hired = false): number {
  let fit: number;
  switch (holdLayoutFor(viewW, viewH)) {
    case 'desk':
      fit = Math.floor((0.94 * viewH - DESK_CHROME_PX) / holdH);
      break;
    case 'upright':
      fit = Math.min(Math.floor((viewH - UPRIGHT_CHROME_PX) / holdH), Math.floor((viewW - 48) / holdW));
      break;
    case 'sideways':
      fit = Math.min(
        Math.floor((viewH - SIDEWAYS_CHROME_PX - (hired ? SIDEWAYS_HIRED_PX : 0)) / holdH),
        Math.floor((viewW * 0.4) / holdW),
      );
  }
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
