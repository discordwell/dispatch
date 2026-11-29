import { describe, it, expect } from 'vitest';
import { Effects, MIN_FLOAT_PX } from '../src/render/effects';
import { computeTransform, mapFrame } from '../src/render/viewport';

const desk = () => computeTransform(mapFrame(1440, 900, { left: 0, bottom: 0 }));

/** A 2D context that records the text it is asked to draw and the font it was drawn in. */
function recorder() {
  const texts: { text: string; px: number; x: number; y: number }[] = [];
  const arcs: number[] = [];
  const ctx = {
    font: '',
    save() {},
    restore() {},
    beginPath() {},
    stroke() {},
    arc(_x: number, _y: number, r: number) {
      arcs.push(r);
    },
    strokeText() {},
    fillText(text: string, x: number, y: number) {
      texts.push({ text, px: Number(/(\d+)px/.exec(ctx.font)?.[1]), x, y });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, arcs };
}

describe('map feedback', () => {
  // Regression: 'expired' and '+§' were drawn in map units, so a phone's half-size map gave 9 px words.
  it('draws an expiry and a payout legibly on a phone-sized map', () => {
    const phone = computeTransform(mapFrame(390, 844, { left: 6, bottom: 64 }));
    expect(phone.scale).toBeLessThan(0.6);
    const fx = new Effects();
    fx.expire({ x: 100, y: 100 }, 0);
    fx.deliver({ x: 300, y: 200 }, 456, 0);
    const { ctx, texts, arcs } = recorder();
    fx.render(ctx, 100, phone);
    expect(texts.map((t) => t.text)).toEqual(['expired', '+§456']);
    for (const t of texts) expect(t.px).toBeGreaterThanOrEqual(MIN_FLOAT_PX);
    expect(arcs).toHaveLength(2); // a ring marks the expiry as well as the delivery
  });

  it('keeps the desk size: text grows with the map', () => {
    const t = desk();
    const fx = new Effects();
    fx.expire({ x: 100, y: 100 }, 0);
    const { ctx, texts } = recorder();
    fx.render(ctx, 0, t);
    expect(texts[0]!.px).toBe(Math.round(18 * t.scale));
  });

  it('places each float over its map point and lets it rise, then drops it', () => {
    const t = desk();
    const fx = new Effects();
    fx.deliver({ x: 370, y: 455 }, 10, 0);
    const a = recorder();
    fx.render(a.ctx, 0, t);
    const b = recorder();
    fx.render(b.ctx, 1000, t);
    expect(a.texts[0]!.x).toBeCloseTo(370 * t.scale + t.ox);
    expect(a.texts[0]!.y).toBeLessThan(455 * t.scale + t.oy);
    expect(b.texts[0]!.y).toBeLessThan(a.texts[0]!.y);
    const c = recorder();
    fx.render(c.ctx, 5000, t);
    expect(c.texts).toHaveLength(0);
  });
});
