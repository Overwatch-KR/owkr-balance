export const ARCADE_DURATION_MS = 10_000;
export const ARCADE_HIT_POINTS = 10;
export const ARCADE_CENTER_HIT_POINTS = 15;
export const ARCADE_CENTER_RATIO = .34;
export const ARCADE_MISS_PENALTY = 3;
export const ARCADE_MIN_SHOT_GAP_MS = 25;
export const ARCADE_RANK_PAGE_SIZE = 20;
export const ARCADE_TARGET_DIAMETER = .115;
const TARGET_VISIBLE_MS = 880;
const BLINK_AT_MS = 380;
const TRAIL_DURATION_MS = 270;

export type ArcadePoint = { x: number; y: number };
export type ArcadeTarget = { index: number; spawnedAt: number; first: ArcadePoint; second: ArcadePoint | null };
export type ArcadeRecord = { score: number };
export type ArcadeShot = ArcadePoint & { at: number };
export const ARCADE_WEAPONS = ['revolver', 'swatter'] as const;
export type ArcadeWeapon = typeof ARCADE_WEAPONS[number];
export const ARCADE_TIERS = [
  { id: 'bronze', label: '브론즈', minimum: 0 },
  { id: 'silver', label: '실버', minimum: 60 },
  { id: 'gold', label: '골드', minimum: 108 },
  { id: 'platinum', label: '플래티넘', minimum: 186 },
  { id: 'diamond', label: '다이아몬드', minimum: 280 },
  { id: 'master', label: '마스터', minimum: 390 },
  { id: 'grandmaster', label: '그랜드마스터', minimum: 516 },
  { id: 'champion', label: '챔피언', minimum: 658 },
] as const;
export type ArcadeTier = typeof ARCADE_TIERS[number]['id'];

export function getArcadeTierProgress(score: number) {
  const nextIndex = ARCADE_TIERS.findIndex(tier => score < tier.minimum);
  const next = ARCADE_TIERS[nextIndex] ?? null;
  const current = next ? ARCADE_TIERS[nextIndex - 1] ?? ARCADE_TIERS[0] : ARCADE_TIERS[ARCADE_TIERS.length - 1];
  return { current, next, remaining: next ? next.minimum - score : 0 };
}

export type ArcadeRankEntry = {
  displayName: string; rank: number; isYou: boolean; tier: ArcadeTier; score: number; weapon?: ArcadeWeapon; avatarUrl?: string;
};
export type ArcadeRankChange = { from: number | null; to: number };
export type ArcadeTierDistribution = { tier: ArcadeTier; count: number }[];
export type ArcadeRanking = { entries: ArcadeRankEntry[]; mine: ArcadeRankEntry | null; total: number };

export interface ArcadeRound {
  seed: number;
  centerBonus: boolean;
  target: ArcadeTarget;
  score: number;
  combo: number;
  lastShotAt: number;
}

export interface ArcadeFrame {
  index: number;
  remaining: number;
  target: ArcadePoint | null;
  trail: ArcadePoint | null;
}

export function makeArcadeTarget(index: number, spawnedAt: number, previous: ArcadePoint | null = null, random = Math.random): ArcadeTarget {
  const pointAwayFrom = (origin: ArcadePoint | null): ArcadePoint => {
    const point = { x: .14 + random() * .72, y: .20 + random() * .60 };
    return origin && Math.hypot(point.x - origin.x, point.y - origin.y) < .30
      ? { x: origin.x + (origin.x < .5 ? .32 : -.32), y: point.y }
      : point;
  };
  const first = pointAwayFrom(previous);
  return { index, spawnedAt, first, second: index % 3 === 0 ? pointAwayFrom(first) : null };
}

export function getArcadeFrame(current: ArcadeTarget, elapsed: number): ArcadeFrame | null {
  if (elapsed >= ARCADE_DURATION_MS) return null;
  const { index, spawnedAt, first, second } = current;
  const age = elapsed - spawnedAt;
  const blinked = second !== null && age >= BLINK_AT_MS;
  return {
    index,
    remaining: Math.ceil((ARCADE_DURATION_MS - elapsed) / 1_000),
    target: age < TARGET_VISIBLE_MS ? (blinked ? second : first) : null,
    trail: blinked && age < BLINK_AT_MS + TRAIL_DURATION_MS ? first : null,
  };
}

export function scoreArcadeShot(score: number, combo: number, hit: boolean | 'center') {
  const points = hit === 'center' ? ARCADE_CENTER_HIT_POINTS : ARCADE_HIT_POINTS;
  return hit
    ? { score: score + points + combo, combo: combo + 1 }
    : { score: Math.max(0, score - ARCADE_MISS_PENALTY), combo: 0 };
}

export function betterArcadeRecord(first: ArcadeRecord, second: ArcadeRecord): ArcadeRecord {
  return second.score > first.score ? second : first;
}

function spawnTarget(seed: number, index: number, at: number, previous: ArcadePoint | null) {
  let state = (seed + Math.imul(index + 1, 0x9e3779b9)) | 0;
  return makeArcadeTarget(index, at, previous, () => {
    state = (state + 0x6d2b79f5) | 0;
    let next = Math.imul(state ^ (state >>> 15), state | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 0x1_0000_0000;
  });
}

export function createArcadeRound(seed: number, centerBonus = true): ArcadeRound {
  return { seed, centerBonus, target: spawnTarget(seed, 0, 0, null), score: 0, combo: 0, lastShotAt: -ARCADE_MIN_SHOT_GAP_MS };
}

export function advanceArcadeRound(round: ArcadeRound, at: number): ArcadeFrame | null {
  if (at >= ARCADE_DURATION_MS) return null;
  while (at - round.target.spawnedAt >= TARGET_VISIBLE_MS) {
    const { index, spawnedAt, first, second } = round.target;
    round.target = spawnTarget(round.seed, index + 1, spawnedAt + TARGET_VISIBLE_MS, second ?? first);
    round.combo = 0;
  }
  return getArcadeFrame(round.target, at);
}

/** @description 클릭을 동일한 규칙으로 적용해 서버에서 한 판의 점수를 재현할 수 있게 한다. */
export function applyArcadeShot(round: ArcadeRound, shot: ArcadeShot): { delta: number; centerHit: boolean; frame: ArcadeFrame } | null {
  if (!Number.isInteger(shot.at) || shot.at - round.lastShotAt < ARCADE_MIN_SHOT_GAP_MS
    || ![shot.x, shot.y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return null;
  const frame = advanceArcadeRound(round, shot.at);
  if (!frame?.target) return null;
  round.lastShotAt = shot.at;
  const distance = Math.hypot(shot.x - frame.target.x, (shot.y - frame.target.y) * 10 / 16);
  const radius = ARCADE_TARGET_DIAMETER / 2;
  const hit = distance <= radius;
  const centerHit = round.centerBonus && distance <= radius * ARCADE_CENTER_RATIO;
  const next = scoreArcadeShot(round.score, round.combo, centerHit ? 'center' : hit);
  const delta = next.score - round.score;
  round.score = next.score;
  round.combo = next.combo;
  if (hit) {
    round.target = spawnTarget(round.seed, frame.index + 1, shot.at, frame.target);
    return { delta, centerHit, frame: { ...frame, index: round.target.index, target: round.target.first, trail: null } };
  }
  return { delta, centerHit, frame };
}

export function getArcadeRecord(round: ArcadeRound): ArcadeRecord {
  return { score: round.score };
}
