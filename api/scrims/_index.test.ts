import type { VercelRequest, VercelResponse } from '@vercel/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { activatePublicLink, closeVote } from '../_lib/scrim-store';
import handler from './index';

vi.mock('../_lib/auth', () => ({
    getSessionUser: () => ({ id: 'admin', username: 'admin' }),
    hasValidCsrfToken: () => true,
}));
vi.mock('../_lib/redis', () => ({ getRedis: () => ({}) }));
vi.mock('../_lib/scrim-store', () => ({
    activatePublicLink: vi.fn(),
    closeVote: vi.fn(),
}));

async function patch(body: Record<string, unknown>) {
    const req = { method: 'PATCH', body: { id: 'scrim-1', ...body } } as VercelRequest;
    const response = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    await handler(req, response as unknown as VercelResponse);
    return response;
}

describe('이전 내전 밴 투표 유지 범위', () => {
    beforeEach(() => vi.clearAllMocks());

    it.each([
        { action: 'openVote' },
        { action: 'activateLink', kind: 'vote', regenerate: false },
        { action: 'activateLink', kind: 'vote', regenerate: true },
    ])('이전 클라이언트도 새 투표를 열거나 링크를 발급할 수 없다: %o', async body => {
        expect((await patch(body)).status).toHaveBeenCalledWith(410);
        expect(activatePublicLink).not.toHaveBeenCalled();
        expect(closeVote).not.toHaveBeenCalled();
    });

    it('이전 투표 마감과 만족도 조사 링크 발급은 계속 가능하다', async () => {
        const scrim = { id: 'scrim-1' } as Awaited<ReturnType<typeof closeVote>>;
        vi.mocked(closeVote).mockResolvedValue(scrim);
        vi.mocked(activatePublicLink).mockResolvedValue(scrim);

        expect((await patch({ action: 'closeVote' })).status).toHaveBeenCalledWith(200);
        expect(closeVote).toHaveBeenCalledWith({}, 'scrim-1');
        expect((await patch({ action: 'activateLink', kind: 'satisfaction', regenerate: true })).status).toHaveBeenCalledWith(200);
        expect(activatePublicLink).toHaveBeenCalledWith({}, 'scrim-1', 'satisfaction', true);
    });
});
