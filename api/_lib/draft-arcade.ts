import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { VercelResponse } from '@vercel/node';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import {
  ARCADE_DURATION_MS, ARCADE_MIN_SHOT_GAP_MS, ARCADE_RANK_PAGE_SIZE, ARCADE_TIERS, ARCADE_WEAPONS, applyArcadeShot, createArcadeRound, getArcadeRecord, getArcadeTierProgress,
  type ArcadeRankChange, type ArcadeRankEntry, type ArcadeRanking, type ArcadeTierDistribution, type ArcadeWeapon,
} from '../../domains/draft/shared/public.js';
import { getRedis } from './redis.js';

const LEGACY_SCORES = 'draft:v1:arcade:scores';
const SCORES = 'draft:v1:arcade:scores-points';
const SCORES_MIGRATED = 'draft:v1:arcade:scores-migrated';
const NAMES = 'draft:v1:arcade:names';
const LEGACY_SCORE_MULTIPLIER = 10_001;
const RUN_EXPIRY_SECONDS = 90;
const ISSUER = 'owkr-draft-arcade-v1';
const submissionSchema = z.object({
  action: z.literal('arcade-finish'),
  roomCode: z.string(),
  ticket: z.string().max(2048),
  shots: z.array(z.object({
    at: z.number().int().min(0).max(ARCADE_DURATION_MS - 1),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }).strict()).max(Math.ceil(ARCADE_DURATION_MS / ARCADE_MIN_SHOT_GAP_MS)),
}).strict();
const discordIdSchema = z.string().regex(/^\d{17,20}$/);
const avatarHashSchema = z.string().regex(/^(a_)?[a-f0-9]{32}$/);
const weaponSchema = z.enum(ARCADE_WEAPONS);
const playerSchema = z.string().regex(/^[a-f0-9]{64}$/);
const ticketSchema = z.object({
  jti: z.string().uuid(), roomCode: z.string(), handleHash: z.string(),
  player: playerSchema, displayName: z.string().min(1).max(100),
  discordId: discordIdSchema.optional(), avatarHash: avatarHashSchema.nullable().optional(), weapon: weaponSchema.optional(),
  scoring: z.literal(2).optional(), seed: z.number().int().min(0).max(0xffff_ffff), issuedAt: z.number().int(),
});
const identitySchema = z.object({
  discordId: discordIdSchema, displayName: z.string().min(1).max(100), avatarHash: avatarHashSchema.nullable().optional(),
});
const startSchema = z.object({ weapon: weaponSchema.optional() });
const listSchema = z.object({ offset: z.number().int().min(0).max(1_000_000).optional() });
const avatarSchema = z.object({ player: playerSchema, signature: playerSchema });

interface ArcadeProfile {
  name: string;
  discordId?: string;
  avatarHash?: string | null;
  weapon?: ArcadeWeapon;
  weaponScore?: number;
}

const COPY_LEGACY_SCORES = `
if redis.call('EXISTS', KEYS[3]) == 1 then return 0 end
local rows = redis.call('ZRANGE', KEYS[1], 0, -1, 'WITHSCORES')
for index = 1, #rows, 2 do
  local points = math.floor(tonumber(rows[index + 1]) / tonumber(ARGV[1]))
  redis.call('ZADD', KEYS[2], 'GT', points, rows[index])
end
redis.call('SET', KEYS[3], '1')
return 1
`;

const STORE_RESULT = `
local existing = redis.call('GET', KEYS[3])
if existing then
  if existing == ARGV[4] then return {1, 0, 0} end
  if string.sub(existing, 1, 65) ~= ARGV[4] .. ':' then return {0, 0, 0} end
  local from, to = string.match(existing, ':(%d+):(%d+)$')
  return {1, tonumber(from), tonumber(to)}
end
local best = redis.call('ZSCORE', KEYS[1], ARGV[1])
local from = best and redis.call('ZCOUNT', KEYS[1], '(' .. best, '+inf') + 1 or 0
local profile = cjson.decode(ARGV[3])
local stored = redis.call('HGET', KEYS[2], ARGV[1])
local previous = stored and cjson.decode(stored) or {}
previous.name = profile.name
if profile.avatarHash ~= nil then
  previous.discordId = profile.discordId
  previous.avatarHash = profile.avatarHash
end
local rank = from
if not best or tonumber(ARGV[2]) > tonumber(best) then
  previous.weapon = profile.weapon
  previous.weaponScore = tonumber(ARGV[2])
  redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1])
  rank = redis.call('ZCOUNT', KEYS[1], '(' .. ARGV[2], '+inf') + 1
end
redis.call('HSET', KEYS[2], ARGV[1], cjson.encode(previous))
redis.call('SET', KEYS[3], ARGV[4] .. ':' .. from .. ':' .. rank, 'EX', ARGV[5])
return {1, from, rank}
`;

type ArcadeAction = 'arcade-start' | 'arcade-finish' | 'arcade-rankings' | 'arcade-distribution';

export function isDraftArcadeAction(action: unknown): action is ArcadeAction {
  return action === 'arcade-start' || action === 'arcade-finish' || action === 'arcade-rankings' || action === 'arcade-distribution';
}

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
async function ensureArcadeScores(redis: NonNullable<ReturnType<typeof getRedis>>) {
  if (await redis.exists(SCORES_MIGRATED)) return;
  await redis.eval<[number], number>(COPY_LEGACY_SCORES, [LEGACY_SCORES, SCORES, SCORES_MIGRATED], [LEGACY_SCORE_MULTIPLIER]);
}
const signingKey = (secret: string) => createHmac('sha256', secret).update(ISSUER).digest();

const avatarSignature = (secret: string, player: string) => createHmac('sha256', secret)
  .update(`owkr-arcade-avatar-v1:${player}`).digest('hex');

/** @description 인증된 랭킹에서 발급된 주소로 디스코드 이미지의 바이트만 반환한다. */
export async function handleDraftArcadeAvatar(query: unknown, secret: string, res: VercelResponse) {
  const avatar = avatarSchema.safeParse(query);
  if (!avatar.success) return res.status(404).end();
  const { player, signature } = avatar.data;
  if (!timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(avatarSignature(secret, player), 'hex'))) {
    return res.status(404).end();
  }
  try {
    const profile = await getRedis()?.hget<ArcadeProfile>(NAMES, player);
    const id = discordIdSchema.safeParse(profile?.discordId);
    const image = avatarHashSchema.safeParse(profile?.avatarHash);
    if (!id.success || !image.success) return res.status(404).end();
    const response = await fetch(`https://cdn.discordapp.com/avatars/${id.data}/${image.data}.webp?size=64`, {
      signal: AbortSignal.timeout(4000), redirect: 'error',
    });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/webp') return res.status(404).end();
    const data = Buffer.from(await response.arrayBuffer());
    if (!data.length || data.length > 256 * 1024) return res.status(404).end();
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).end(data);
  } catch {
    return res.status(404).end();
  }
}

async function getRanking(redis: NonNullable<ReturnType<typeof getRedis>>, player: string, offset: number, secret: string): Promise<ArcadeRanking> {
  const pipeline = redis.pipeline()
    .zrange<(string | number)[]>(SCORES, offset, offset + ARCADE_RANK_PAGE_SIZE - 1, { rev: true, withScores: true })
    .zscore(SCORES, player)
    .zcard(SCORES);
  const [raw, myScore, total] = await pipeline.exec();
  const rows: { member: string; points: number }[] = [];
  for (let index = 0; index < raw.length; index += 2) {
    rows.push({ member: String(raw[index]), points: Number(raw[index + 1]) });
  }
  const members = [...new Set([...rows.map(row => row.member), player])];
  const [profiles, previousHigher, myHigher] = await Promise.all([
    redis.hmget<Record<string, ArcadeProfile>>(NAMES, ...members),
    offset > 0 && rows.length > 0 ? redis.zcount(SCORES, `(${rows[0].points}`, '+inf') : 0,
    myScore === null ? 0 : redis.zcount(SCORES, `(${myScore}`, '+inf'),
  ]);
  const entry = (member: string, score: number, rank: number): ArcadeRankEntry => {
    const profile = profiles?.[member];
    return {
      displayName: profile?.name ?? '디스코드 참가자',
      tier: getArcadeTierProgress(score).current.id,
      score,
      rank,
      isYou: member === player,
      ...(profile?.weapon && (profile.weaponScore === undefined || profile.weaponScore === score) && { weapon: profile.weapon }),
      ...(profile?.avatarHash && { avatarUrl: `/api/draft-participant?player=${member}&signature=${avatarSignature(secret, member)}` }),
    };
  };
  let rank = previousHigher + 1;
  const entries = rows.map((row, index) => {
    if (index > 0 && rows[index - 1].points !== row.points) rank = offset + index + 1;
    return entry(row.member, row.points, rank);
  });
  const mine = myScore === null ? null : entry(player, myScore, myHigher + 1);
  return { entries, mine, total };
}

/** @description 방 쿠키로 발급된 판만 인정하고, 서버가 클릭 기록을 재생해 역대 기록을 갱신한다. */
export async function handleDraftArcade(
  action: ArcadeAction, body: unknown, roomCode: string, handle: string, secret: string, res: VercelResponse,
  verifyIdentity: () => Promise<unknown>,
) {
  const redis = getRedis();
  if (!redis) return res.status(503).json({ error: '랭킹 저장소에 연결할 수 없습니다.' });
  if (action === 'arcade-finish') {
    const submission = submissionSchema.safeParse(body);
    if (!submission.success) return res.status(400).json({ error: '미니게임 기록 형식을 확인해 주세요.' });
    const { ticket, shots } = submission.data;
    let claims: z.infer<typeof ticketSchema>;
    try {
      claims = ticketSchema.parse(jwt.verify(ticket, signingKey(secret), { algorithms: ['HS256'], issuer: ISSUER }));
    } catch {
      return res.status(401).json({ error: '랭킹 도전 시간이 만료되었습니다.' });
    }
    if (claims.roomCode !== roomCode || claims.handleHash !== hash(handle)) {
      return res.status(403).json({ error: '이 참가자 계정에서 시작한 도전만 저장할 수 있습니다.' });
    }
    if (Date.now() - claims.issuedAt < ARCADE_DURATION_MS) {
      return res.status(400).json({ error: '10초 도전을 끝내야 기록을 저장할 수 있습니다.' });
    }
    const round = createArcadeRound(claims.seed, claims.scoring === 2);
    for (const shot of shots) {
      if (!applyArcadeShot(round, shot)) return res.status(400).json({ error: '클릭 기록을 확인할 수 없습니다.' });
    }
    const record = getArcadeRecord(round);
    await ensureArcadeScores(redis);
    const profile: ArcadeProfile = { name: claims.displayName, discordId: claims.discordId, avatarHash: claims.avatarHash, weapon: claims.weapon };
    const [saved, from, to] = await redis.eval<(string | number)[], [number, number, number]>(
      STORE_RESULT, [SCORES, NAMES, `draft:v1:arcade:used:${claims.jti}`],
      [claims.player, record.score, JSON.stringify(profile), hash(JSON.stringify(shots)), RUN_EXPIRY_SECONDS],
    );
    if (saved !== 1) return res.status(409).json({ error: '이미 기록을 저장한 도전입니다.' });
    const rankChange: ArcadeRankChange | null = to > 0 && (!from || to < from) ? { from: from || null, to } : null;
    return res.status(200).json({ record, ranking: await getRanking(redis, claims.player, 0, secret), rankChange });
  }

  const identity = identitySchema.safeParse(await verifyIdentity());
  if (!identity.success) return res.status(502).json({ error: '참가자 정보를 확인하지 못했습니다.' });
  if (action === 'arcade-distribution' || action === 'arcade-rankings') await ensureArcadeScores(redis);
  if (action === 'arcade-distribution') {
    const transaction = redis.multi();
    ARCADE_TIERS.forEach(({ minimum }, index) => {
      const next = ARCADE_TIERS[index + 1];
      transaction.zcount(SCORES, minimum, next ? `(${next.minimum}` : '+inf');
    });
    const counts = await transaction.exec<number[]>();
    const distribution: ArcadeTierDistribution = ARCADE_TIERS.map(({ id }, index) => ({ tier: id, count: counts[index] }));
    return res.status(200).json(distribution);
  }
  const player = hash(`owkr-arcade${identity.data.discordId}`);
  if (action === 'arcade-rankings') {
    const list = listSchema.safeParse(body);
    if (!list.success) return res.status(400).json({ error: '랭킹 페이지를 확인해 주세요.' });
    return res.status(200).json(await getRanking(redis, player, list.data.offset ?? 0, secret));
  }
  const start = startSchema.safeParse(body);
  if (!start.success) return res.status(400).json({ error: '사용할 무기를 확인해 주세요.' });
  const seed = randomBytes(4).readUInt32LE();
  const ticket = jwt.sign({ seed, scoring: 2, player, roomCode, handleHash: hash(handle), issuedAt: Date.now(),
    ...identity.data, weapon: start.data.weapon }, signingKey(secret),
  { algorithm: 'HS256', issuer: ISSUER, jwtid: randomUUID(), expiresIn: RUN_EXPIRY_SECONDS });
  return res.status(200).json({ seed, ticket, scoring: 2 });
}
