import { describe, it, expect } from 'vitest';
import { liveryOf } from '../src/render/livery';
import { COL } from '../src/render/paint';
import { createGameState } from '../src/core/setup';
import { bookNpc } from '../src/state/actions';

describe('airship livery', () => {
  // Regression: every route was the same teal, so five crossing routes could not be told apart.
  it("gives each of a level's own airships its own colour, the first the map's verdigris", () => {
    for (let level = 1; level <= 5; level++) {
      const s = createGameState(level);
      const colours = s.ships.map((sh) => liveryOf(s, sh));
      expect(new Set(colours).size).toBe(s.ships.length);
      expect(colours[0]).toBe(COL.verd2);
    }
  });

  it('keeps every colour while charters join and leave', () => {
    const s = createGameState(5);
    const before = s.ships.map((sh) => liveryOf(s, sh));
    const [a, b] = s.npcOffers;
    const first = bookNpc(s, a!.id, a!.nearCityId)!;
    const second = bookNpc(s, b!.id, b!.nearCityId)!;
    const charterColour = liveryOf(s, s.ships.find((sh) => sh.id === second)!);
    s.ships = s.ships.filter((sh) => sh.id !== first);
    expect(s.ships.filter((sh) => sh.owned).map((sh) => liveryOf(s, sh))).toEqual(before);
    expect(liveryOf(s, s.ships.find((sh) => sh.id === second)!)).toBe(charterColour);
  });
});
