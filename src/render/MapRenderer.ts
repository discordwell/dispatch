import { polylinePosition, remainingPath, routePolyline, routeProgress } from '../core/geometry';
import type { GameState, Vec2 } from '../core/types';
import { COL, badgeSize, cityRadius, paintAirship, paintCity, paintCityMap, paintRoutePath, paintScreenBackground, plateSize, plateTextSize } from './paint';
import { layoutPlates } from './plates';
import { liveryOf } from './livery';
import { computeTransform, mapFrame, shipAnchor, type HudBox, type MapFrame, type Transform } from './viewport';
import type { Pick, Rect } from './hitTest';
import { Effects } from './effects';
import { inviteDocks } from '../state/actions';
import cityMapUrl from '../assets/zybourne-city.png';
import { config } from '../config';

/**
 * Flood-fill the map's white surround to transparent from the border inward, so interior whites
 * survive and the sepia panel shows behind the city. The raw image when the canvas read fails.
 */
function knockOutWhiteBackground(img: HTMLImageElement): CanvasImageSource {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return img;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return img;
  ctx.drawImage(img, 0, 0);
  let data: ImageData;
  try {
    data = ctx.getImageData(0, 0, w, h);
  } catch {
    return img; // tainted canvas — shouldn't happen for a same-origin asset
  }
  const px = data.data;
  const visited = new Uint8Array(w * h);
  const stack: number[] = [];
  const isWhite = (p: number): boolean => {
    const i = p * 4;
    return px[i]! >= 242 && px[i + 1]! >= 242 && px[i + 2]! >= 242 && px[i + 3]! > 0;
  };
  const consider = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (visited[p]) return;
    visited[p] = 1;
    if (isWhite(p)) stack.push(p);
  };
  for (let x = 0; x < w; x++) {
    consider(x, 0);
    consider(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    consider(0, y);
    consider(w - 1, y);
  }
  while (stack.length) {
    const p = stack.pop()!;
    px[p * 4 + 3] = 0; // transparent
    const x = p % w;
    const y = (p / w) | 0;
    consider(x + 1, y);
    consider(x - 1, y);
    consider(x, y + 1);
    consider(x, y - 1);
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

export class MapRenderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private frame: MapFrame = { x: 46, y: 46, w: 1, h: 1, pinTop: false };
  transform: Transform = { scale: 1, ox: 0, oy: 0 };
  selected: Pick | null = null;
  /** Each dock's nameplate as last drawn (map units), for hit-testing. */
  readonly plates = new Map<string, Rect>();
  private effects = new Effects();
  private mapImg: CanvasImageSource | null = null;
  private mapReady = false;
  private still = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2d canvas context unavailable');
    this.ctx = ctx;
    this.resize();
    // Preload the city-map raster; the rAF loop redraws each frame, so it appears once ready.
    const img = new Image();
    img.onload = () => {
      // Knock out the GIF's flat white surround so the sepia ground shows through the frame.
      this.mapImg = knockOutWhiteBackground(img);
      this.mapReady = true;
    };
    img.src = cityMapUrl;
  }

  /** Re-measure the canvas; on a phone the map keeps clear of the HUD. */
  resize(hud: HudBox = { left: 0, bottom: 0 }): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = this.canvas.clientWidth || window.innerWidth;
    const cssH = this.canvas.clientHeight || window.innerHeight;
    this.dpr = dpr;
    this.cssW = cssW;
    this.cssH = cssH;
    this.frame = mapFrame(cssW, cssH, hud);
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
  }

  /** Where the map's middle is across the screen (CSS px), which the desk HUD centres on. */
  mapCentreX(): number {
    const t = computeTransform(this.frame);
    return t.ox + (config.MAP_W * t.scale) / 2;
  }

  /** Where the map's bottom edge is on screen (CSS px); an upright layout's board sheet stays below it. */
  mapBottom(): number {
    const t = computeTransform(this.frame);
    return t.oy + config.MAP_H * t.scale;
  }

  setSelection(sel: Pick | null): void {
    this.selected = sel;
  }

  effectDeliver(p: Vec2, amount: number): void {
    this.effects.deliver(p, amount, performance.now());
  }
  effectExpire(p: Vec2): void {
    this.effects.expire(p, performance.now());
  }
  effectCost(p: Vec2, amount: number): void {
    this.effects.cost(p, amount, performance.now());
  }

  render(s: GameState): void {
    const ctx = this.ctx;
    const { cssW, cssH, dpr } = this;

    // screen-space ground
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintScreenBackground(ctx, cssW, cssH);

    // world-space content (device = dpr · (world · scale + offset))
    const t = computeTransform(this.frame);
    this.transform = t;
    ctx.setTransform(dpr * t.scale, 0, 0, dpr * t.scale, dpr * t.ox, dpr * t.oy);
    ctx.lineCap = 'round';

    paintCityMap(ctx, this.mapReady ? this.mapImg : null);

    // active-request counts (+ urgency) per origin city
    const counts = new Map<string, number>();
    const urgent = new Set<string>();
    for (const r of s.requests) {
      if (r.status === 'active') {
        counts.set(r.originId, (counts.get(r.originId) ?? 0) + 1);
        if (r.expiresAtMs - s.clockMs < 15_000) urgent.add(r.originId);
      }
    }
    const pulse = this.still.matches ? 1 : 0.5 + 0.5 * Math.sin(performance.now() / 220);
    const invite = inviteDocks(s);

    // routes (beneath nodes): what is left of each trip, in its ship's colour; a selected ship's on top
    const sel = this.selected;
    const selShip = sel?.type === 'ship' ? sel.id : null;
    const flying = s.ships.filter((sh) => sh.route && (sh.status === 'flying' || sh.status === 'repositioning'));
    flying.sort((a, b) => Number(a.id === selShip) - Number(b.id === selShip));
    for (const ship of flying) {
      const route = ship.route!;
      const fade = selShip && ship.id !== selShip ? 0.35 : 1;
      paintRoutePath(ctx, remainingPath(ship.pos, route.stops, route.nextStopIndex), liveryOf(s, ship), fade);
    }

    // bookable charters (faint, tethered to the city they hover near)
    for (const o of s.npcOffers) {
      const city = s.cities.find((c) => c.id === o.nearCityId);
      ctx.save();
      ctx.globalAlpha = 0.5;
      if (city) {
        ctx.strokeStyle = COL.verd1;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.moveTo(o.spawn.x, o.spawn.y);
        ctx.lineTo(city.x, city.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      paintAirship(ctx, o.spawn, 0, { owned: false, selected: false, loading: false });
      ctx.restore();
    }

    // cities, each nameplate placed clear of the others
    const hubId = s.cities[0]?.id;
    const textPx = (id: string) => plateTextSize(id === hubId, t.scale);
    const badge = badgeSize(t.scale);
    const plates = layoutPlates(
      s.cities.map((c) => ({ id: c.id, x: c.x, y: c.y, r: cityRadius(c.id === hubId), badge: badge.r, ...plateSize(ctx, c.name, c.id === hubId, textPx(c.id)) })),
    );
    this.plates.clear();
    for (const c of s.cities) {
      const plate = plates.get(c.id)!;
      paintCity(
        ctx,
        c,
        {
          hub: c.id === hubId,
          activeCount: counts.get(c.id) ?? 0,
          selected: sel?.type === 'city' && sel.id === c.id,
          urgent: urgent.has(c.id),
          invite: invite.has(c.id),
          pulse,
          textPx: textPx(c.id),
          badge,
        },
        plate,
      );
      this.plates.set(c.id, plate);
    }

    // ships (above)
    for (const ship of s.ships) {
      const a = shipAnchor(s, ship);
      let angle = 0;
      const route = ship.route;
      if (route && (ship.status === 'flying' || ship.status === 'repositioning')) {
        const pts = routePolyline(route.from, route.stops);
        const prog = routeProgress(route.departedAtMs, route.arriveAtMs, s.clockMs);
        const p0 = polylinePosition(pts, Math.max(0, prog - 0.01));
        const p1 = polylinePosition(pts, Math.min(1, prog + 0.01));
        angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      }
      paintAirship(ctx, a, angle, {
        owned: ship.owned,
        selected: sel?.type === 'ship' && sel.id === ship.id,
        loading: ship.status === 'loading',
        livery: liveryOf(s, ship),
      });
    }

    // transient feedback (payout float-ups, delivery rings) atop the map, sized in screen pixels
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.effects.render(ctx, performance.now(), t);
  }
}
