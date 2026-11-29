import { config } from '../config';
import type { Vec2 } from '../core/types';
import type { Rect } from './hitTest';

/** Palette (mirrors styles/tokens.css). Canvas wants literals. */
export const COL = {
  sepia0: '#160f08',
  sepia1: '#241a10',
  sepia2: '#34261a',
  parch0: '#c9b48a',
  parch1: '#ddc9a0',
  parch2: '#efe3c6',
  parchInk: '#2b2018',
  brass0: '#6b4e0a',
  brass1: '#9a7414',
  brass2: '#c79a2e',
  brass3: '#e8c87a',
  brassHi: '#f8e7b0',
  verd1: '#3a7d6e',
  verd2: '#5fae9b',
  danger: '#a83232',
  dangerHi: '#e0654f',
  gold: '#e8c87a',
} as const;

const TAU = Math.PI * 2;

/** Screen-space ground behind the map. */
export function paintScreenBackground(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createRadialGradient(w * 0.5, h * 0.32, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  g.addColorStop(0, COL.sepia2);
  g.addColorStop(1, COL.sepia0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** World-space city-map background: the Zybourne City raster inside a brass frame. */
export function paintCityMap(ctx: CanvasRenderingContext2D, img: CanvasImageSource | null): void {
  const W = config.MAP_W;
  const H = config.MAP_H;
  const r = 26;

  // drop shadow + base panel (shows through if the image hasn't loaded yet)
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = COL.sepia2;
  roundRect(ctx, 0, 0, W, H, r);
  ctx.fill();
  ctx.restore();

  // the map raster, clipped to the rounded panel
  ctx.save();
  roundRect(ctx, 0, 0, W, H, r);
  ctx.clip();
  if (img) {
    ctx.drawImage(img, 0, 0, W, H);
  } else {
    ctx.fillStyle = COL.parch1;
    ctx.fillRect(0, 0, W, H);
  }
  // edge vignette — settles the bright raster into the steampunk surround
  const v = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.44, W * 0.5, H * 0.5, Math.max(W, H) * 0.66);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(28,18,8,0.42)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  paintBrassFrame(ctx, W, H, r);
}

/** Brass frame + corner rivets around the map panel. */
function paintBrassFrame(ctx: CanvasRenderingContext2D, W: number, H: number, r: number): void {
  ctx.lineJoin = 'round';
  const fg = ctx.createLinearGradient(0, 0, 0, H);
  fg.addColorStop(0, COL.brass3);
  fg.addColorStop(0.5, COL.brass1);
  fg.addColorStop(1, COL.brass0);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 10;
  roundRect(ctx, 5, 5, W - 10, H - 10, r - 4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(20,15,8,0.6)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 10, 10, W - 20, H - 20, r - 8);
  ctx.stroke();

  for (const [cx, cy] of [
    [16, 16],
    [W - 16, 16],
    [16, H - 16],
    [W - 16, H - 16],
  ] as const) {
    rivet(ctx, cx, cy, 5);
  }
}

function rivet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0.5, x, y, r);
  g.addColorStop(0, COL.brassHi);
  g.addColorStop(1, COL.brass0);
  ctx.fillStyle = g;
  disc(ctx, x, y, r);
  ctx.strokeStyle = 'rgba(20,15,8,0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export interface CityPaintOpts {
  hub: boolean;
  activeCount: number;
  selected: boolean;
  urgent: boolean;
  /** Orders wait here and nothing has been sent yet this shift: a brass ring breathes round it. */
  invite: boolean;
  pulse: number; // 0..1, for pulsing the badge when a request is about to expire
  /** Nameplate text size, map units (plateTextSize). */
  textPx: number;
  /** The order badge's radius and number size, map units (badgeSize). */
  badge: BadgeSize;
}

/** A dock's drawn radius (map units). */
export function cityRadius(hub: boolean): number {
  return hub ? 15 : 10;
}

// The least screen size of a dock's name: a phone draws the map at half size, which left 6 px names.
export const MIN_PLATE_TEXT_PX = 8.5;

const PLATE_TEXT = { hub: 16, dock: 13 };
const PLATE_H = { hub: 22, dock: 19 };

/** A nameplate's text size in map units: its desk size, or larger when the map is drawn small. */
export function plateTextSize(hub: boolean, mapScale: number): number {
  return Math.max(hub ? PLATE_TEXT.hub : PLATE_TEXT.dock, MIN_PLATE_TEXT_PX / mapScale);
}

function plateFont(px: number): string {
  return `600 ${px}px Georgia, 'Times New Roman', serif`;
}

// The least screen size of the order count in a dock's badge: at desk size a phone drew it at 6 px.
export const MIN_BADGE_TEXT_PX = 10;
const BADGE: BadgeSize = { r: 9, text: 12 };

export interface BadgeSize {
  r: number;
  text: number;
}

/** A dock's order badge in map units: its desk size, or larger when the map is drawn small. */
export function badgeSize(mapScale: number): BadgeSize {
  const k = Math.max(1, MIN_BADGE_TEXT_PX / (BADGE.text * mapScale));
  return { r: BADGE.r * k, text: BADGE.text * k };
}

/** The centre of a dock's order badge, up and to the right of a dock of radius `r`. */
export function badgeCentre(x: number, y: number, r: number, badgeR: number): { x: number; y: number } {
  return { x: x + r + badgeR - 7, y: y - r - badgeR + 7 };
}

/** The size (map units) of a dock's nameplate with its text at `px`; the bezel grows with the text. */
export function plateSize(ctx: CanvasRenderingContext2D, name: string, hub: boolean, px: number): { w: number; h: number } {
  ctx.font = plateFont(px);
  const k = px / (hub ? PLATE_TEXT.hub : PLATE_TEXT.dock);
  return { w: ctx.measureText(name).width + 20 * k, h: (hub ? PLATE_H.hub : PLATE_H.dock) * k };
}

/** Paints a dock, its nameplate in `plate` (map units, from layoutPlates). */
export function paintCity(ctx: CanvasRenderingContext2D, c: { name: string; x: number; y: number }, o: CityPaintOpts, plate: Rect): void {
  const R = cityRadius(o.hub);

  // ground shadow
  ctx.save();
  ctx.fillStyle = 'rgba(40,26,16,0.30)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + R * 0.7, R * 1.25, R * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  if (o.invite && !o.selected) {
    ctx.save();
    ctx.globalAlpha = 0.55 + 0.45 * o.pulse;
    ctx.strokeStyle = COL.brassHi;
    ctx.lineWidth = 4;
    ctx.shadowColor = COL.brassHi;
    ctx.shadowBlur = 18;
    disc(ctx, c.x, c.y, R + 9 + 8 * o.pulse);
    ctx.stroke();
    ctx.restore();
  }

  if (o.selected) {
    ctx.strokeStyle = COL.verd2;
    ctx.lineWidth = 3;
    ctx.shadowColor = COL.verd2;
    ctx.shadowBlur = 14;
    disc(ctx, c.x, c.y, R + 7);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // brass node
  const g = ctx.createRadialGradient(c.x - R * 0.35, c.y - R * 0.4, 1, c.x, c.y, R);
  g.addColorStop(0, COL.brassHi);
  g.addColorStop(0.55, COL.brass2);
  g.addColorStop(1, COL.brass0);
  ctx.fillStyle = g;
  disc(ctx, c.x, c.y, R);
  ctx.fill();
  ctx.strokeStyle = COL.sepia1;
  ctx.lineWidth = 2;
  ctx.stroke();

  // clock-face center
  ctx.fillStyle = COL.sepia1;
  disc(ctx, c.x, c.y, R * 0.42);
  ctx.fill();
  ctx.strokeStyle = COL.brass3;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(c.x, c.y);
  ctx.lineTo(c.x, c.y - R * 0.32);
  ctx.moveTo(c.x, c.y);
  ctx.lineTo(c.x + R * 0.24, c.y + R * 0.1);
  ctx.stroke();

  // label — a small engraved brass nameplate: warm and in-world, legible over the busy map
  ctx.font = plateFont(o.textPx);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const { x: plX, y: plY, w: plW, h: plH } = plate;
  const plCX = plX + plW / 2;
  const plCY = plY + plH / 2;

  // plate with a soft drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  const pg = ctx.createLinearGradient(0, plY, 0, plY + plH);
  pg.addColorStop(0, COL.brass3);
  pg.addColorStop(0.5, COL.brass2);
  pg.addColorStop(1, COL.brass1);
  ctx.fillStyle = pg;
  roundRect(ctx, plX, plY, plW, plH, 5);
  ctx.fill();
  ctx.restore();

  // engraved bezel: dark keyline + inner highlight
  ctx.strokeStyle = 'rgba(26,16,8,0.78)';
  ctx.lineWidth = 1;
  roundRect(ctx, plX + 0.5, plY + 0.5, plW - 1, plH - 1, 5);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,246,214,0.5)';
  roundRect(ctx, plX + 1.5, plY + 1.5, plW - 3, plH - 3, 4);
  ctx.stroke();

  // engraved text: a light relief under dark ink
  ctx.fillStyle = 'rgba(255,247,218,0.5)';
  ctx.fillText(c.name, plCX, plCY + 1);
  ctx.fillStyle = COL.sepia1;
  ctx.fillText(c.name, plCX, plCY);

  // active-request badge (pulses red when a request is about to expire)
  if (o.activeCount > 0) {
    const { x: bx, y: by } = badgeCentre(c.x, c.y, R, o.badge.r);
    const urg = o.urgent ? o.pulse : 0;
    ctx.fillStyle = o.urgent ? COL.dangerHi : COL.danger;
    ctx.shadowColor = 'rgba(224,101,79,0.85)';
    ctx.shadowBlur = 8 + urg * 14;
    disc(ctx, bx, by, o.badge.r + urg * 2.5);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = COL.brassHi;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${o.badge.text}px ui-monospace, monospace`;
    ctx.fillText(String(o.activeCount), bx, by + 1);
  }
}

/** The rest of a ship's route in its livery colour; `alpha` fades it while another ship is selected. */
export function paintRoutePath(ctx: CanvasRenderingContext2D, pts: Vec2[], color: string, alpha = 1): void {
  if (pts.length < 2) return;
  ctx.save();
  // glow
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.3 * alpha;
  ctx.lineWidth = 7;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  polyline(ctx, pts);
  ctx.stroke();
  // a dark bed under the dashes, so any colour reads over streets, parks and water
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.55 * alpha;
  ctx.strokeStyle = COL.sepia0;
  ctx.lineWidth = 3.6;
  polyline(ctx, pts);
  ctx.stroke();
  // dashed core
  ctx.globalAlpha = 0.95 * alpha;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = color;
  polyline(ctx, pts);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

export interface ShipPaintOpts {
  owned: boolean;
  selected: boolean;
  loading: boolean;
  /** Tail fin colour, matching the ship's route; an unhired charter has none. */
  livery?: string;
}

export function paintAirship(ctx: CanvasRenderingContext2D, pos: Vec2, angle: number, o: ShipPaintOpts): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(angle);
  const L = 17;
  const Hh = 7;

  if (o.selected) {
    ctx.strokeStyle = COL.verd2;
    ctx.lineWidth = 2;
    ctx.shadowColor = COL.verd2;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.ellipse(0, 0, L + 6, Hh + 7, 0, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // envelope
  const g = ctx.createLinearGradient(0, -Hh, 0, Hh);
  g.addColorStop(0, o.owned ? COL.brassHi : COL.verd2);
  g.addColorStop(0.5, o.owned ? COL.brass2 : COL.verd1);
  g.addColorStop(1, o.owned ? COL.brass0 : '#244c44');
  ctx.fillStyle = g;
  ctx.strokeStyle = COL.sepia1;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, L, Hh, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // tail fin
  ctx.fillStyle = o.livery ?? (o.owned ? COL.brass0 : '#244c44');
  ctx.beginPath();
  ctx.moveTo(-L + 1, 0);
  ctx.lineTo(-L - 6, -6);
  ctx.lineTo(-L - 6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // gondola
  ctx.fillStyle = COL.sepia1;
  roundRect(ctx, -5, Hh - 1, 10, 5, 2);
  ctx.fill();

  // loading pulse
  if (o.loading) {
    ctx.fillStyle = COL.gold;
    ctx.globalAlpha = 0.9;
    disc(ctx, L + 6, 0, 2.5);
    ctx.fill();
  }
  ctx.restore();
}

// ── primitives ────────────────────────────────────────────────────────────────
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}
function polyline(ctx: CanvasRenderingContext2D, pts: Vec2[]): void {
  ctx.beginPath();
  const first = pts[0];
  if (!first) return;
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p) ctx.lineTo(p.x, p.y);
  }
}
