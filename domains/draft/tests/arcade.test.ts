import { describe, expect, it } from 'vitest';
import { ARCADE_CENTER_RATIO, ARCADE_DURATION_MS, ARCADE_TARGET_DIAMETER, advanceArcadeRound, applyArcadeShot, betterArcadeRecord, createArcadeRound, getArcadeFrame,
  getArcadeRecord, getArcadeTierProgress, makeArcadeTarget, scoreArcadeShot } from '../shared/public.js';

describe('waiting arcade round', () => {
  it('moves a target a discernible distance and briefly leaves a trail', () => {
    const target = makeArcadeTarget(0, 0, null, () => .5);
    const initial = getArcadeFrame(target, 0)!;
    const blinked = getArcadeFrame(target, 380)!;
    expect(initial.target).not.toEqual(blinked.target);
    expect(blinked.trail).toEqual(initial.target);
    expect(getArcadeFrame(target, 700)?.trail).toBeNull();
    expect(getArcadeFrame(target, 880)?.target).toBeNull();
    expect(getArcadeFrame(target, ARCADE_DURATION_MS)).toBeNull();
  });

  it('allows immediate replacements away from the last target at any point in the round', () => {
    const previous = { x: .5, y: .5 };
    const next = makeArcadeTarget(17, 7_225, previous, () => .5);
    const frame = getArcadeFrame(next, 7_225)!;
    expect(frame).toMatchObject({ index: 17, remaining: 3 });
    expect(Math.hypot(next.first.x - previous.x, next.first.y - previous.y)).toBeGreaterThan(.30);
    expect(frame.target).toEqual(next.first);
    expect(getArcadeFrame(next, 8_104)?.target).toEqual(next.first);
  });

  it('replaces the best only when the score improves', () => {
    const best = { score: 145 };
    expect(betterArcadeRecord(best, { score: 144 })).toBe(best);
    expect(betterArcadeRecord(best, { score: 145 })).toBe(best);
    expect(betterArcadeRecord(best, { score: 146 })).toEqual({ score: 146 });
  });

  it('replays the same clicks identically even when no animation frames were rendered', () => {
    const client = createArcadeRound(4);
    const server = createArcadeRound(4);
    for (const at of [70, 280, 1_800, 2_000]) {
      for (let frame = at - 55; frame <= at; frame += 7) advanceArcadeRound(client, frame);
      const point = advanceArcadeRound(client, at)!.target!;
      const shot = { ...point, at };
      expect(applyArcadeShot(client, shot)).toEqual(applyArcadeShot(server, shot));
    }
    expect(getArcadeRecord(server)).toEqual({ score: 62 });
    expect(applyArcadeShot(server, { x: .1, y: .1, at: 2_001 })).toBeNull();
    expect(applyArcadeShot(server, { x: .1, y: .1, at: ARCADE_DURATION_MS })).toBeNull();
  });

  it('distinguishes the visible center, outer ring and missed shots', () => {
    const radius = ARCADE_TARGET_DIAMETER / 2;
    for (const [distance, delta, centerHit] of [
      [ARCADE_CENTER_RATIO - .01, 15, true],
      [ARCADE_CENTER_RATIO + .01, 10, false],
      [1.01, 0, false],
    ] as const) {
      const round = createArcadeRound(4);
      const target = advanceArcadeRound(round, 100)!.target!;
      const shot = { x: target.x + radius * distance, y: target.y, at: 100 };
      expect(applyArcadeShot(round, shot)).toMatchObject({ delta, centerHit });
    }
    const legacy = createArcadeRound(4, false);
    const target = advanceArcadeRound(legacy, 100)!.target!;
    expect(applyArcadeShot(legacy, { ...target, at: 100 })).toMatchObject({ delta: 10, centerHit: false });
  });

  it('adds one bonus point per prior consecutive hit and deducts misses without going below zero', () => {
    expect(scoreArcadeShot(0, 0, true)).toEqual({ score: 10, combo: 1 });
    expect(scoreArcadeShot(10, 1, true)).toEqual({ score: 21, combo: 2 });
    expect(scoreArcadeShot(21, 2, true)).toEqual({ score: 33, combo: 3 });
    expect(scoreArcadeShot(33, 3, false)).toEqual({ score: 30, combo: 0 });
    expect(scoreArcadeShot(30, 0, true)).toEqual({ score: 40, combo: 1 });
    expect(scoreArcadeShot(2, 0, false)).toEqual({ score: 0, combo: 0 });
  });
});

describe('arcade ranks', () => {
  it.each([
    [0, 'bronze', 60], [59, 'bronze', 1], [60, 'silver', 48],
    [108, 'gold', 78], [186, 'platinum', 94], [280, 'diamond', 110],
    [390, 'master', 126], [516, 'grandmaster', 142], [657, 'grandmaster', 1], [658, 'champion', 0],
  ])('maps %i points to %s with %i points to the next tier', (score, tier, remaining) => {
    const progress = getArcadeTierProgress(score);
    expect(progress.current.id).toBe(tier);
    expect(progress.remaining).toBe(remaining);
    if (remaining === 0) expect(progress.next).toBeNull();
  });
});
