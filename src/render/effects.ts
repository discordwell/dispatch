import type { Vec2 } from '../core/types';
import { COL } from './paint';
import { worldToScreen, type Transform } from './viewport';

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  born: number;
  ttl: number;
}
interface Ring {
  x: number;
  y: number;
  color: string;
  born: number;
  ttl: number;
}

const FLOAT_PX = 18;
// The least screen size of a float's text: on a phone the map draws at half size, which left 9 px words.
export const MIN_FLOAT_PX = 16;

/** How much the feedback grows on screen per map unit: with the map, but never below the text floor. */
export function feedbackScale(mapScale: number): number {
  return Math.max(mapScale, MIN_FLOAT_PX / FLOAT_PX);
}

/** Transient feedback at map points (payout float-ups, delivery and expiry rings), drawn in screen space atop the map. */
export class Effects {
  private floats: FloatText[] = [];
  private rings: Ring[] = [];

  deliver(p: Vec2, amount: number, now: number): void {
    this.floats.push({
      x: p.x,
      y: p.y,
      text: `+§${Math.round(amount).toLocaleString('en-US')}`,
      color: COL.brassHi,
      born: now,
      ttl: 1500,
    });
    this.rings.push({ x: p.x, y: p.y, color: COL.brass3, born: now, ttl: 720 });
  }

  expire(p: Vec2, now: number): void {
    this.floats.push({ x: p.x, y: p.y, text: 'expired', color: COL.dangerHi, born: now, ttl: 1400 });
    this.rings.push({ x: p.x, y: p.y, color: COL.dangerHi, born: now, ttl: 720 });
  }

  /** A charter's fixed hire fee, floated where the contract hull launches. */
  cost(p: Vec2, amount: number, now: number): void {
    this.floats.push({
      x: p.x,
      y: p.y,
      text: `−§${Math.round(amount).toLocaleString('en-US')}`,
      color: COL.dangerHi,
      born: now,
      ttl: 1500,
    });
  }

  clear(): void {
    this.floats.length = 0;
    this.rings.length = 0;
  }

  /** Draw with the context in CSS pixels (no map transform); `t` places each map point. */
  render(ctx: CanvasRenderingContext2D, now: number, t: Transform): void {
    const k = feedbackScale(t.scale);
    for (const r of this.rings) {
      const age = (now - r.born) / r.ttl;
      if (age >= 1) continue;
      const p = worldToScreen(r, t);
      ctx.save();
      ctx.globalAlpha = 1 - age;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2 * k;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (8 + age * 28) * k, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(FLOAT_PX * k)}px ui-monospace, monospace`;
    for (const f of this.floats) {
      const age = (now - f.born) / f.ttl;
      if (age >= 1) continue;
      const p = worldToScreen(f, t);
      const y = p.y - (18 + age * 32) * k;
      ctx.save();
      ctx.globalAlpha = 1 - age * age;
      ctx.lineWidth = 3.5 * k;
      ctx.strokeStyle = 'rgba(20,15,8,0.65)';
      ctx.strokeText(f.text, p.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, p.x, y);
      ctx.restore();
    }

    this.floats = this.floats.filter((f) => now - f.born < f.ttl);
    this.rings = this.rings.filter((r) => now - r.born < r.ttl);
  }
}
