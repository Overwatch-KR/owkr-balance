import { createHash } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceArcadeRound, createArcadeRound } from '../../domains/draft/shared/public.js';
import handler from './index.js';

const redis = vi.hoisted(() => {
  const pipeline = { zrange: vi.fn().mockReturnThis(), zscore: vi.fn().mockReturnThis(), zcard: vi.fn().mockReturnThis(), zcount: vi.fn().mockReturnThis(),
    exec: vi.fn().mockResolvedValue([[], null, 0]) };
  return { query: pipeline, pipeline: vi.fn(() => pipeline), multi: vi.fn(() => pipeline), hmget: vi.fn().mockResolvedValue(null), zcount: vi.fn().mockResolvedValue(0),
    hget: vi.fn(), exists: vi.fn().mockResolvedValue(1), eval: vi.fn().mockResolvedValue([1, 2, 1]) };
});
vi.mock('../_lib/redis.js', () => ({ getRedis: () => redis }));

const roomCode = 'ROOM234567';
const session = 'h'.repeat(43);
const discordId = '123456789012345678';
const avatarHash = 'a'.repeat(32);
const player = createHash('sha256').update('owkr-arcade' + discordId).digest('hex');

async function post(body: object, handle = session, room = roomCode, origin = 'https://site.example.invalid') {
  const request = { method: 'POST', body: { roomCode: room, ...body }, headers: {
    host: 'site.example.invalid', origin, 'content-type': 'application/json',
    cookie: `owkr_draft_participant_${room}=${handle}`,
  } } as VercelRequest;
  const response = { status: vi.fn().mockReturnThis(), json: vi.fn(), setHeader: vi.fn() };
  await handler(request, response as unknown as VercelResponse);
  return { status: response.status.mock.calls[0][0], body: response.json.mock.calls[0][0] };
}

beforeEach(() => {
  vi.useFakeTimers();
  redis.query.exec.mockResolvedValue([[], null, 0]);
  redis.hmget.mockResolvedValue(null);
  vi.stubEnv('APP_ORIGIN', 'https://site.example.invalid');
  vi.stubEnv('DRAFT_REALTIME_URL', 'https://draft.example.invalid');
  vi.stubEnv('DRAFT_BRIDGE_SECRET', 'x'.repeat(40));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ discordId, displayName: '하늘', avatarHash }))));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.clearAllMocks(); });

describe('ranked waiting arcade', () => {
  it('requires a same-site request and a room-scoped participant session', async () => {
    expect((await post({ action: 'arcade-start' }, session, roomCode, 'https://other.invalid')).status).toBe(403);
    expect((await post({ action: 'arcade-start' }, '')).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('accepts a completed same-session run and calculates the result from its clicks', async () => {
    const started = await post({ action: 'arcade-start', weapon: 'revolver' });
    expect(started.status).toBe(200);
    expect(fetch).toHaveBeenCalledWith('https://draft.example.invalid/bridge/participant/arcade-identity', expect.anything());
    const { seed, ticket, scoring } = started.body;
    expect(scoring).toBe(2);
    const point = advanceArcadeRound(createArcadeRound(seed), 100)!.target!;
    const finish = { action: 'arcade-finish', ticket, shots: [{ ...point, at: 100 }] };
    expect((await post(finish)).status).toBe(400);
    vi.advanceTimersByTime(10_000);
    expect((await post(finish, 'z'.repeat(43))).status).toBe(403);
    expect((await post(finish, session, 'ROOM234568')).status).toBe(403);
    expect((await post({ ...finish, score: 9999 })).status).toBe(400);
    expect((await post({ ...finish, weapon: 'swatter' })).status).toBe(400);
    redis.exists.mockResolvedValueOnce(0);
    const completed = await post(finish);
    expect(completed.body.record).toEqual({ score: 15 });
    expect(redis.eval).toHaveBeenCalledTimes(2);
    expect(redis.eval.mock.calls[0][1]).toEqual(['draft:v1:arcade:scores', 'draft:v1:arcade:scores-points', 'draft:v1:arcade:scores-migrated']);
    expect(redis.eval.mock.calls[1][2][1]).toBe(15);
    expect(JSON.parse(redis.eval.mock.calls[1][2][2])).toEqual({ name: '하늘', discordId, avatarHash, weapon: 'revolver' });
    expect(completed.body.rankChange).toEqual({ from: 2, to: 1 });
  });

  it('returns a signed same-site avatar and serves only the authenticated record image', async () => {
    redis.query.exec.mockResolvedValue([[player, 10], 10, 1]);
    redis.hmget.mockResolvedValue({ [player]: { name: '하늘', discordId, avatarHash, weapon: 'revolver' } });
    redis.hget.mockResolvedValue({ name: '하늘', discordId, avatarHash });
    vi.mocked(fetch).mockImplementationOnce(async () => new Response(JSON.stringify({ discordId, displayName: '하늘' })))
      .mockImplementationOnce(async () => new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'image/webp' } }));
    const { body } = await post({ action: 'arcade-rankings' });
    expect(body.mine).toMatchObject({ weapon: 'revolver', avatarUrl: expect.stringMatching(/^\/api\/draft-participant\?player=/) });
    expect(body.mine).toMatchObject({ score: 10, tier: 'bronze' });
    expect(body.entries[0]).toMatchObject({ tier: 'bronze', score: 10 });
    expect(body.entries[0]).not.toHaveProperty('precision');
    expect(body.mine).not.toHaveProperty('precision');
    expect(JSON.stringify(body)).not.toContain(discordId);
    const query = Object.fromEntries(new URL(body.mine.avatarUrl, 'https://site.example.invalid').searchParams);
    const response = () => ({ status: vi.fn().mockReturnThis(), end: vi.fn(), setHeader: vi.fn() });
    const read = async (requestQuery: Record<string, string>) => {
      const res = response();
      await handler({ method: 'GET', query: requestQuery } as unknown as VercelRequest, res as unknown as VercelResponse);
      return res;
    };
    expect((await read({ ...query, signature: '0'.repeat(64) })).status).toHaveBeenCalledWith(404);
    expect(redis.hget).not.toHaveBeenCalled();
    const served = await read(query);
    expect(served.status).toHaveBeenCalledWith(200);
    expect(served.end).toHaveBeenCalledWith(Buffer.from([1, 2]));
    expect(fetch).toHaveBeenLastCalledWith(`https://cdn.discordapp.com/avatars/${discordId}/${avatarHash}.webp?size=64`, expect.anything());
  });

  it('counts the entire leaderboard using disjoint point ranges', async () => {
    redis.query.exec.mockResolvedValueOnce([2, 0, 0, 0, 0, 0, 0, 1]);
    const { status, body } = await post({ action: 'arcade-distribution' });
    expect(status).toBe(200);
    expect(body).toHaveLength(8);
    expect(body[0]).toEqual({ tier: 'bronze', count: 2 });
    expect(body[7]).toEqual({ tier: 'champion', count: 1 });
    expect(redis.query.zcount).toHaveBeenNthCalledWith(1, 'draft:v1:arcade:scores-points', 0, '(60');
    expect(redis.query.zcount).toHaveBeenNthCalledWith(2, 'draft:v1:arcade:scores-points', 60, '(108');
    expect(redis.query.zcount).toHaveBeenLastCalledWith('draft:v1:arcade:scores-points', 658, '+inf');
    expect(await post({ action: 'arcade-distribution' }, '')).toMatchObject({ status: 401 });
  });

  it('shares ranks for equal scores, including across a page boundary', async () => {
    redis.query.exec.mockResolvedValue([[player, 60, 'second-tied', 60, 'lower', 59], 60, 30]);
    redis.zcount.mockResolvedValueOnce(19).mockResolvedValueOnce(19);
    const { status, body } = await post({ action: 'arcade-rankings', offset: 20 });
    expect(status).toBe(200);
    expect(body.entries.map((entry: { rank: number }) => entry.rank)).toEqual([20, 20, 23]);
    expect(body.mine.rank).toBe(20);
  });

  it('uses the same account key across rooms and returns neither handles nor account IDs', async () => {
    const first = await post({ action: 'arcade-rankings' });
    const second = await post({ action: 'arcade-rankings' }, 'q'.repeat(43), 'ROOM234568');
    const pipeline = redis.pipeline.mock.results[0].value;
    expect(pipeline.zscore.mock.calls[0][1]).toBe(pipeline.zscore.mock.calls[1][1]);
    expect(first.body).toEqual({ entries: [], mine: null, total: 0 });
    expect(second.body).toEqual(first.body);
    expect(JSON.stringify(second.body)).not.toContain(discordId);
  });
});
