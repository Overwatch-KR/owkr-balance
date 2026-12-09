import type { ArcadeRankChange, ArcadeRanking, ArcadeRecord, ArcadeShot, ArcadeTierDistribution, ArcadeWeapon } from '#domain/draft';

async function arcadeRequest<T>(roomCode: string, body: object, signal?: AbortSignal, keepalive = false): Promise<T> {
  const response = await fetch('/api/draft-participant', {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, roomCode }), signal: signal ?? AbortSignal.timeout(12_000), keepalive,
  });
  const payload = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? '랭킹을 불러오지 못했습니다.');
  return payload;
}

export function getArcadeRanking(roomCode: string, offset: number, signal: AbortSignal) {
  return arcadeRequest<ArcadeRanking>(roomCode, { action: 'arcade-rankings', offset }, signal);
}

export function getArcadeTierDistribution(roomCode: string, signal: AbortSignal) {
  return arcadeRequest<ArcadeTierDistribution>(roomCode, { action: 'arcade-distribution' }, signal);
}

export function startRankedArcade(roomCode: string, weapon: ArcadeWeapon, signal: AbortSignal) {
  return arcadeRequest<{ ticket: string; seed: number; scoring?: 2 }>(roomCode, { action: 'arcade-start', weapon }, signal);
}

export function finishRankedArcade(roomCode: string, ticket: string, shots: ArcadeShot[]) {
  return arcadeRequest<{ record: ArcadeRecord; ranking: ArcadeRanking; rankChange?: ArcadeRankChange | null }>(
    roomCode, { action: 'arcade-finish', ticket, shots }, undefined, true,
  );
}
