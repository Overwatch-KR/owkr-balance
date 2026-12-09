import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DraftParticipantWaiting } from './draft-participant-waiting';

describe('participant admission screen', () => {
  it('shows successful login while waiting for a roster without a ready or voting action', () => {
    const html = renderToStaticMarkup(<DraftParticipantWaiting admission={{ status: 'WAITING', displayName: '하늘', participantCount: 4 }} error="" login={() => {}} onOpenArcade={() => {}} />);
    expect(html).toContain('디스코드 로그인 완료'); expect(html).toContain('참가 명단 준비 중');
    expect(html).toContain('/mascot/dou-default.svg');
    expect(html).toContain('티어를 아직 안 올렸다면 디스코드 내전 티어 채널에 남겨 주세요.');
    expect(html).toContain('팀이 정해지면 자동으로 입장합니다.'); expect(html).toContain('명단 등록 4/10명');
    expect(html).toContain('미니게임 하기');
    expect(html).not.toContain('/draft-arcade/');
    expect(html).not.toContain('상태가 자동으로 갱신됩니다.');
    expect(html).not.toContain('준비 완료'); expect(html).not.toContain('투표하기');
  });
  it('shows exclusion rather than a new login requirement when the ten-player roster omits the account', () => {
    const html = renderToStaticMarkup(<DraftParticipantWaiting admission={{ status: 'EXCLUDED', displayName: '하늘', participantCount: 10 }} error="" login={() => {}} onOpenArcade={() => {}} />);
    expect(html).toContain('이번 내전 명단에 포함되지 않았습니다'); expect(html).toContain('디스코드 로그인 완료');
    expect(html).toContain('참여 예정이라면 운영자에게 명단을 확인해 주세요.');
    expect(html).not.toContain('자동으로 입장');
    expect(html).not.toContain('미니게임 하기');
    expect(html).not.toContain('/mascot/dou-default.svg');
    expect(html).toContain('다른 디스코드 계정');
    expect(html).toContain('<img src="/brand/discord-symbol-white.svg" alt="" aria-hidden="true"');
  });
});
