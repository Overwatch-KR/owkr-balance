import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DRAFT_MAP_CATALOG } from '#domain/draft';
import { DraftMapPick } from './draft-map-pick';
import type { DraftRoomSnapshot } from '#domain/draft';
import { DraftSelection } from './draft-selection';
import { DraftGameSummary } from './draft-game-summary';
import { DraftBanResult } from './draft-ban-result';
import { DraftMapReveal } from './draft-map-reveal';
import { DraftMapVoteSlots } from './draft-map-vote-slots';
import { DraftRoomPanel } from './draft-room-panel';
import { DraftOperatorActions } from './draft-operator-actions';
import { DraftConnectionStatus } from './draft-connection-status';
import { getDraftGuidance, getDraftPrimaryAction, getDraftStep, getDraftTeamScores, clearDraftBanRank, getDraftTeamLabel } from './draft-room-view';

function snapshot(): DraftRoomSnapshot {
  return {
    roomCode: 'EXAMPLE234', gameId: 'game', gameIndex: 1, epoch: 1, roomRevision: 1, expiresAt: 10000,
    phase: 'HERO_VOTING', timer: { phase: 'HERO_VOTING', status: 'ACTIVE', deadlineAt: 9000, remainingMs: null, expiresAt: 10000, epoch: 1 },
    participants: [{ userSheetId: 'self', discordId: 'self', displayName: '하늘', team: 'A', role: 'TANK', slot: 0 },
      { userSheetId: 'ally', discordId: 'ally', displayName: '별빛', team: 'A', role: 'SUPPORT', slot: 1 },
      { userSheetId: 'enemy', discordId: 'enemy', displayName: '상대', team: 'B', role: 'SUPPORT', slot: 1 }],
    selfDiscordId: 'self', isOperator: false, selfReady: false, readyCount: 0, availableMapCount: 4, availableMaps: [], mapSelection: { mode: 'VOTE', pickerDiscordId: null }, inputConnected: true,
    heroes: [{ heroId: 'ana', nameKo: '아나', role: 'SUPPORT', active: true }, { heroId: 'dva', nameKo: 'D.Va', role: 'TANK', active: true },
      { heroId: 'sombra', nameKo: '솜브라', role: 'DPS', active: true }], stageKind: 'BAN', candidates: null,
    mapResult: { resolutionId: 'map', method: 'WEIGHTED', selectedOption: 'map', totals: {}, draws: [], firstAttackTeam: 'A',
      map: { mapId: 'map', canonicalMapId: 'map', nameKo: '왕의 길', nameEn: 'Kings Row', mode: 'HYBRID', active: true } },
    heroResult: { resolutionId: 'result', catalogVersion: 'example', firstTeam: 'B', scores: { A: [], B: [] },
      slots: [{ team: 'B', heroId: 'ana', skipped: [] }, { team: 'A', heroId: null, skipped: [] }, { team: 'A', heroId: 'dva', skipped: [] }, { team: 'B', heroId: 'sombra', skipped: [] }],
      bannedHeroIds: ['ana', 'dva', 'sombra'], roleCounts: { TANK: 1, DPS: 1, SUPPORT: 1 }, draws: [] },
    ballots: { self: { discordId: 'self', ballotRevision: 1, selection: ['ana', 'dva', 'sombra'], locked: false },
      teammates: [{ discordId: 'ally', ballotRevision: 1, selection: ['dva', 'sombra', 'ana'], locked: true }], confirmedCounts: { A: 1, B: 0 }, mapTotals: null },
    playStatus: 'NOT_STARTED', serverNow: 1000,
  };
}
function render(content: React.ReactNode) {
  const client = new QueryClient();
  client.setQueryData(['draft-asset-manifest'], { assets: ['ana', 'dva', 'sombra'].map(id => ({ id, kind: 'heroes', localPath: `/hero/test/${id}.webp` })) });
  return renderToStaticMarkup(<QueryClientProvider client={client}>{content}</QueryClientProvider>);
}

describe('draft selection and ban results', () => {
  it('팀 확인 중인 참가자에게만 미니게임을 열어 준다', () => {
    const view = snapshot();
    const controller = { snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
    expect(render(<DraftRoomPanel onOpenArcade={vi.fn()} controller={controller} />)).not.toContain('미니게임 하기');
    view.phase = 'LOBBY';
    view.stageKind = null;
    view.ballots = null;
    view.heroResult = null;
    expect(render(<DraftRoomPanel onOpenArcade={vi.fn()} controller={controller} />)).toContain('미니게임 하기');
    expect(render(<DraftRoomPanel onOpenArcade={vi.fn()} controller={{ ...controller, connected: false }} />)).not.toContain('미니게임 하기');
    expect(render(<DraftRoomPanel onOpenArcade={vi.fn()} controller={controller} admin />)).not.toContain('미니게임 하기');
  });

  it('공수 미배정 투표 칸은 팀 번호로 색상을 구분하고 추첨 칸은 단색이다', () => {
    const props = { optionId: 'map', name: '예제 맵', count: 3, teamCounts: { A: 2, B: 1 } };
    const normal = render(<DraftMapVoteSlots {...props} />);
    expect(normal.match(/data-team="A" data-color="red"/g)).toHaveLength(2);
    expect(normal.match(/data-team="B" data-color="blue"/g)).toHaveLength(1);
    expect(render(<DraftMapVoteSlots optionId="map" name="예제 맵" count={3} />)).not.toContain('data-color');
  });

  it('왕의 길 투표 칸은 후보별 공수 색을 적용하고 이스페란사·무작위는 로비 색을 적용한다', () => {
    const view = snapshot();
    view.phase = 'MAP_VOTING'; view.stageKind = 'MAP';
    const kingsRow = DEFAULT_DRAFT_MAP_CATALOG.entries.find(map => map.mapId === 'kings-row')!;
    const esperanca = DEFAULT_DRAFT_MAP_CATALOG.entries.find(map => map.mapId === 'esperanca')!;
    const maps = [kingsRow, { ...kingsRow, mapId: 'kings-row-swapped' }, esperanca];
    view.candidates = { resolutionId: 'map', catalogVersion: 'test', mapHistoryRevision: 1, eligiblePool: maps,
      candidates: maps.map((map, index) => ({ map, firstAttackTeam: index === 0 ? 'A' : index === 1 ? 'B' : null })),
      randomPool: [kingsRow], remainingMapsConfirmed: false, diversityExceptionReason: null, draws: [] };
    const options = [...maps.map(map => map.mapId), 'RANDOM'];
    view.ballots = { ...view.ballots!, mapTotals: Object.fromEntries(options.map(id => [id, 3])),
      mapTeamTotals: Object.fromEntries(options.map(id => [id, { A: 2, B: 1 }])) };
    const markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    const slots = [...markup.matchAll(/class="draft-map-vote-slots"[\s\S]*?<\/div>/g)].map(match => match[0]);
    expect(slots).toHaveLength(4);
    expect(slots.map(slot => [...slot.matchAll(/data-color="(.*?)"/g)].map(match => match[1]))).toEqual([
      ['red', 'red', 'blue'], ['blue', 'blue', 'red'], ['red', 'red', 'blue'], ['red', 'red', 'blue'],
    ]);
    expect(markup).toContain('이스페란사');
  });

  it.each(['A', 'B', null] as const)('선공 %s의 명단과 밴에 공격 빨강·수비 파랑을 표시한다', firstAttackTeam => {
    const view = snapshot();
    view.phase = 'HERO_RESOLVED'; view.ballots = null;
    view.mapResult = { ...view.mapResult!, firstAttackTeam,
      map: DEFAULT_DRAFT_MAP_CATALOG.entries.find(map => map.mapId === (firstAttackTeam ? 'kings-row' : 'esperanca'))! };
    const markup = render(<DraftRoomPanel controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    for (const [team, name] of [['A', '하늘'], ['B', '상대']] as const) {
      const color = team === (firstAttackTeam ?? 'A') ? 'red' : 'blue';
      const roster = markup.slice(markup.indexOf(`data-roster-team="${team}"`));
      expect(roster.slice(0, roster.indexOf('>'))).toContain(`border-${color}-500`);
      expect(roster).toContain(name);
      const bans = [...markup.matchAll(/data-ban-order="\d"[\s\S]*?<\/li>/g)].map(match => match[0])
        .filter(slot => slot.includes(`data-ban-team="${team}"`));
      expect(bans).toHaveLength(2);
      for (const ban of bans) {
        expect(ban).toContain(`border-${color}-500/70`);
        expect(ban).toContain(`bg-${color}-500`);
        expect(ban).toContain(`${getDraftTeamLabel(team, firstAttackTeam)} 선택`);
      }
    }
  });

  it('추첨 후에는 후보나 무작위 목록 없이 확정 맵 하나만 표시한다', () => {
    const view = snapshot();
    view.phase = 'MAP_RESOLVED';
    view.mapResult = { ...view.mapResult!, rollDurationMs: 2400 };
    view.timer = { ...view.timer, phase: 'MAP_RESOLVED', status: 'PAUSED', deadlineAt: null, remainingMs: 4000 };
    const markup = render(<DraftMapReveal snapshot={view} />);
    expect(markup).toContain('aria-label="확정 맵 확인"');
    expect(markup.match(/<figure/g)).toHaveLength(1);
    expect(markup).toContain('>왕의 길</h2>');
    expect(markup).not.toContain('draft-map-roll-option');
    expect(markup).not.toContain('무작위 · 미사용 맵');
  });

  it('맵 자동 준비 후에도 맵을 수정할 수 있고 자동 준비 버튼으로는 취소할 수 없다', () => {
    const view = snapshot();
    view.phase = 'MAP_VOTING'; view.stageKind = 'MAP';
    const maps = DEFAULT_DRAFT_MAP_CATALOG.entries;
    view.candidates = { resolutionId: 'map', catalogVersion: 'test', mapHistoryRevision: 1, eligiblePool: maps,
      candidates: maps.slice(0, 3).map(map => ({ map, firstAttackTeam: null })), randomPool: maps.slice(3),
      remainingMapsConfirmed: false, diversityExceptionReason: null, draws: [] };
    view.ballots = { ...view.ballots!, self: { ...view.ballots!.self!, selection: [maps[0].mapId], locked: true } };
    const controller = { snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
    let markup = render(<DraftSelection controller={controller} />);
    expect(markup).toContain('맵을 누르면 자동 준비됩니다.');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>.*?<\/svg>자동 준비 완료<\/button>/);
    expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*aria-pressed="(?:true|false)"/);
    expect(markup).not.toContain('선택 확정');
    expect(markup).not.toContain('우리 팀 선택 현황');
    expect(markup).not.toContain('draft-team-list');
    expect(markup).not.toContain('>저장</button>');
    expect(getDraftGuidance(view)).toContain('마감 전까지 선택을 수정');
    view.ballots.self!.selection = []; view.ballots.self!.locked = false;
    markup = render(<DraftSelection controller={controller} />);
    expect(markup).toContain('기권 준비');
    view.ballots.self!.locked = true;
    markup = render(<DraftSelection controller={controller} />);
    expect(markup).toContain('준비 취소');
    view.stageStatus = 'SEALED';
    markup = render(<DraftSelection controller={controller} />);
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-pressed="false"/);
  });

  it('본인과 팀원의 이름 아래에 1,2,3순위 초상화를 각자의 표대로 표시한다', () => {
    const markup = render(<DraftSelection controller={{ snapshot: snapshot(), connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    const self = markup.slice(markup.indexOf('aria-label="하늘 내 선택"'), markup.indexOf('aria-label="별빛 선택 현황"'));
    expect(self.indexOf('src="/hero/test/ana.webp"')).toBeLessThan(self.indexOf('src="/hero/test/dva.webp"'));
    expect(self.indexOf('src="/hero/test/dva.webp"')).toBeLessThan(self.indexOf('src="/hero/test/sombra.webp"'));
    const ally = markup.slice(markup.indexOf('aria-label="별빛 선택 현황"'), markup.indexOf('class="draft-candidates"'));
    expect(ally.indexOf('aria-label="별빛 1순위: D.Va"')).toBeLessThan(ally.indexOf('aria-label="별빛 2순위: 솜브라"'));
    expect(ally.indexOf('aria-label="별빛 2순위: 솜브라"')).toBeLessThan(ally.indexOf('aria-label="별빛 3순위: 아나"'));
    expect(self).not.toMatch(/>\s*[123]\s*<\//);
    expect(markup).toContain('aria-label="별빛 3순위: 아나"');
    expect(markup).not.toContain('상대 선택 현황');
    expect(markup).not.toContain('내 밴 순위');
    expect(markup).toContain('aria-label="3순위 위로"');
  });
  it('2픽을 해제해도 3픽 위치와 점수를 유지한다', () => {
    const view = snapshot();
    const selection = clearDraftBanRank(view.ballots!.self!.selection, 1);
    expect(selection).toEqual(['ana', '', 'sombra']);
    view.ballots = { ...view.ballots!, self: { ...view.ballots!.self!, selection }, teammates: [] };
    expect(getDraftTeamScores(view).map(entry => [entry.hero.heroId, entry.points])).toEqual([['ana', 7], ['sombra', 3]]);
    const markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('내 밴 투표 2순위: 선택 없음');
    expect(markup).toContain('내 밴 투표 3순위: 솜브라');
  });
  it('저장된 우리 팀 점수를 합산하고 본인 중복 표와 상대 표를 제외한다', () => {
    const view = snapshot();
    view.ballots = { ...view.ballots!, teammates: [...view.ballots!.teammates, view.ballots!.self!,
      { discordId: 'enemy', ballotRevision: 1, selection: ['ana'], locked: true }] };
    expect(getDraftTeamScores(view).map(entry => [entry.hero.heroId, entry.points])).toEqual([['dva', 12], ['ana', 10], ['sombra', 8]]);
    const markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    const scores = markup.slice(markup.indexOf('aria-label="득표 상위 영웅"'), markup.indexOf('aria-label="우리 팀 선택 현황"'));
    expect(scores).toContain('D.Va 12점');
    expect(scores).not.toMatch(/>\s*[123]순위\s*</);
    const own = markup.slice(markup.indexOf('aria-label="내 밴 투표"'));
    expect([...own.matchAll(/data-my-vote-rank="(.*?)"/g)].map(match => match[1])).toEqual(['1', '2', '3']);
    expect(own.indexOf('내 밴 투표 1순위: 아나')).toBeLessThan(own.indexOf('내 밴 투표 2순위: D.Va'));
    expect(own.indexOf('내 밴 투표 2순위: D.Va')).toBeLessThan(own.indexOf('내 밴 투표 3순위: 솜브라'));
  });
  it('전원 기권이면 팀 점수에 가짜 영웅이나 점수를 채우지 않는다', () => {
    const view = snapshot();
    view.ballots = { ...view.ballots!, self: { ...view.ballots!.self!, selection: [] }, teammates: [] };
    expect(getDraftTeamScores(view)).toEqual([]);
    const markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('1번째: 득표 없음');
    expect(markup).toContain('내 밴 투표 1순위: 선택 없음');
    expect(markup).toContain('기권 준비');
  });
  it('서버 슬롯의 B,A,A,B 순서와 빈 슬롯을 보존하고 팀에 맞는 색을 표시한다', () => {
    const markup = render(<DraftBanResult snapshot={snapshot()} onCopy={vi.fn()} />);
    expect([...markup.matchAll(/data-ban-team="(.*?)"/g)].map(match => match[1])).toEqual(['B', 'A', 'A', 'B']);
    expect(markup).toContain('밴 없음');
    expect(markup).toContain('수비팀 선택');
    expect(markup).toContain('공격팀 선택');
    expect(markup).toContain('1·4번 밴');
    expect(markup).toContain('2·3번 밴');
    expect(markup).toContain('bg-red-500');
    expect(markup).toContain('bg-blue-500');
  });
  it('공격 수비가 없는 맵에서 임의의 진영을 붙이지 않는다', () => {
    const view = snapshot(); view.mapResult = { ...view.mapResult!, firstAttackTeam: null };
    const markup = render(<DraftBanResult snapshot={view} onCopy={vi.fn()} />);
    expect(markup).toContain('1팀 선택'); expect(markup).toContain('2팀 선택');
    expect(markup).not.toContain('공격팀'); expect(markup).not.toContain('수비팀');
  });
  it('선공이 B팀인 맵에서도 밴 결과와 우리 팀 표기를 실제 진영에 맞춘다', () => {
    const view = snapshot(); view.mapResult = { ...view.mapResult!, firstAttackTeam: 'B' };
    expect(getDraftTeamLabel('A', 'B')).toBe('수비팀');
    expect(getDraftTeamLabel('B', 'B')).toBe('공격팀');
    const result = render(<DraftBanResult snapshot={view} onCopy={vi.fn()} />);
    const firstSlot = result.slice(result.indexOf('data-ban-order="1"'), result.indexOf('data-ban-order="2"'));
    expect(firstSlot).toContain('공격팀 선택'); expect(firstSlot).toContain('border-red-500/70');
    const markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('우리 팀 · 수비팀');
    expect(markup).not.toContain('A팀'); expect(markup).not.toContain('B팀');
  });
  it('다른 참가자에게 팟지 확정 버튼을 제공하지 않고 현재 선택자를 안내한다', () => {
    const view = snapshot(); view.phase = 'MAP_PICKING'; view.availableMaps = DEFAULT_DRAFT_MAP_CATALOG.entries;
    view.mapSelection = { mode: 'POTG', pickerDiscordId: 'ally' };
    const markup = render(<DraftMapPick controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('별빛님의 맵 선택을 기다리고 있습니다');
    expect(markup).not.toContain('이 맵으로 확정');
    expect(markup).toMatch(/<article[^>]*aria-label="아틀리스"/);
    expect(markup).toContain('팟지 맵 선정 남은 시간');
    expect(markup).toContain('60초 안에 확정하지 않으면');
  });
  it('지정 선수에게 미사용 전체 맵 탐색과 확정 기능을 제공한다', () => {
    const view = snapshot(); view.phase = 'MAP_PICKING'; view.availableMaps = DEFAULT_DRAFT_MAP_CATALOG.entries;
    view.mapSelection = { mode: 'POTG', pickerDiscordId: 'self' };
    const markup = render(<DraftMapPick controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('미사용 맵 31개'); expect(markup).toContain('맵 검색'); expect(markup).toContain('미사용 맵 목록');
    expect(markup).not.toContain('다음 맵');
    expect(markup.match(/aria-pressed="false"/g)).toHaveLength(31);
    expect(markup).toContain('이 맵으로 확정'); expect(markup).toContain('4초');
  });
  it('전원 기권은 가짜 밴 슬롯이나 선택 팀을 만들지 않는다', () => {
    const view = snapshot(); view.heroResult = { ...view.heroResult!, firstTeam: null, slots: [], bannedHeroIds: [] };
    const markup = render(<DraftBanResult snapshot={view} onCopy={vi.fn()} />);
    expect(markup).toContain('전원 기권'); expect(markup).not.toContain('data-ban-order');
  });
  it('다른 창에 연결을 넘긴 경우 명시적 재연결을 안내하고 입력을 잠근다', () => {
    const markup = render(<DraftRoomPanel controller={{ snapshot: snapshot(), connected: false, connectionReplaced: true,
      pending: false, error: '다른 창에서 연결했습니다.', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('이 창에서 다시 연결');
    expect(markup).toContain('다른 창에서 계속 진행하거나');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-label="아나"/);
  });

  it('밴 준비 완료 후에도 수정할 수 있고 마감 이후에는 입력을 막는다', () => {
    const view = snapshot();
    let markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('자동 준비됩니다.');
    expect(markup).toContain('픽을 해제하면 준비가 풀리고');
    expect(markup).not.toContain('draft-pick-rank');
    expect(markup).not.toContain('7점');
    expect(markup).not.toContain('5점');
    expect(markup).not.toContain('3점');
    expect(markup).toContain('영웅 역할 보기');
    view.ballots = { ...view.ballots!, self: { ...view.ballots!.self!, selection: [] } };
    markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('기권 준비');
    view.ballots.self!.locked = true;
    markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('준비 완료 · 마감 전까지 수정할 수 있습니다.');
    expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*aria-label="아나"/);
    view.stageStatus = 'SEALED';
    markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('투표 마감');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-label="아나"/);
  });

  it('진행 단계를 표시하고 멈춘 상태와 팟지 대기를 구분한다', () => {
    const view = snapshot();
    expect(getDraftStep(view)).toBe(2);
    view.phase = 'MAP_PICKING'; view.mapSelection = { mode: 'POTG', pickerDiscordId: 'ally' };
    expect(getDraftStep(view)).toBe(1);
    expect(getDraftGuidance(view)).toContain('별빛님의 맵 선택을 기다리는 중');
    view.timer.status = 'PAUSED';
    expect(getDraftGuidance(view)).toBe('운영자가 진행을 일시정지했습니다.');
    const markup = render(<DraftRoomPanel controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('밴픽 진행 단계');
    expect(markup).not.toContain('선호 영웅');
    expect(markup).toContain('aria-current="step"');
    expect(markup).toContain('일시정지');
    expect(markup.match(/role="timer"/g)).toHaveLength(1);
    expect(markup).not.toContain('aria-label="남은 시간"');
  });

  it('현재 경기 상태에 맞는 운영 작업을 선택한다', () => {
    const view = snapshot();
    expect(getDraftPrimaryAction(view)).toBeNull();
    view.phase = 'HERO_RESOLVED';
    expect(getDraftPrimaryAction(view)?.type).toBe('game.finishAndNext');
    view.phase = 'COMPLETED';
    expect(getDraftPrimaryAction(view)?.type).toBe('game.finishAndNext');
    view.playStatus = 'PLAYING';
    expect(getDraftPrimaryAction(view)?.type).toBe('game.finishAndNext');
    view.playStatus = 'FINISHED';
    expect(getDraftPrimaryAction(view)?.type).toBe('game.next');
    view.phase = 'HERO_VOTING'; view.playStatus = 'NOT_STARTED'; view.timer.status = 'RECOVERY_PAUSED';
    expect(getDraftPrimaryAction(view)?.type).toBe('draft.resume');
    view.timer.status = 'ROSTER_CHANGED';
    expect(getDraftPrimaryAction(view)).toBeNull();
  });

  it('관리자의 다음 작업을 대화상자 밖에 표시한다', () => {
    const view = snapshot(); view.phase = 'HERO_RESOLVED'; view.isOperator = true; view.ballots = null;
    const markup = render(<DraftRoomPanel controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} admin />);
    expect(markup).toContain('다음 운영 작업');
    expect(markup).toContain('경기 종료 · 다음 경기');
    expect(markup).not.toContain('게임 설정 적용 확인');
    expect(markup).not.toContain('role="dialog"');
  });

  it.each([true, false])('운영자는 관리자 화면 여부(%s)와 관계없이 공유 링크를 복사할 수 있다', admin => {
    const view = snapshot(); view.isOperator = true;
    const controller = { snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
    expect(render(<DraftRoomPanel controller={controller} admin={admin} />)).toContain('공유 링크 복사');
    view.isOperator = false;
    expect(render(<DraftRoomPanel controller={controller} admin={admin} />)).not.toContain('공유 링크 복사');
  });

  it('접속·입력·준비가 부족하면 이름과 이유를 표시하고 시작을 잠근다', () => {
    const view = snapshot(); view.phase = 'LOBBY'; view.isOperator = true; view.readyCount = 9;
    view.progress = Array.from({ length: 10 }, (_, index) => ({ ...view.participants[0], discordId: String(index),
      displayName: index === 9 ? '확인대상' : `참가자${index}`, connectionStatus: index === 9 ? 'DISCONNECTED' : 'CONNECTED',
      inputConnected: index !== 9, ready: index !== 9, confirmed: false, lastJoinedAt: 1, lastDisconnectedAt: null }));
    const controller = { snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
    let markup = render(<DraftOperatorActions controller={controller} execute={vi.fn()} />);
    expect(markup).toContain('미접속: 확인대상');
    expect(markup).not.toContain('미준비: 확인대상');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>밴픽 시작/);
    view.progress = view.progress.map(player => ({ ...player, connectionStatus: 'CONNECTED', inputConnected: true, ready: true }));
    view.readyCount = 10;
    markup = render(<DraftOperatorActions controller={controller} execute={vi.fn()} />);
    expect(markup).toContain('10명 모두 준비되었습니다.');
    expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*>밴픽 시작/);
    view.availableMapCount = 2;
    markup = render(<DraftOperatorActions controller={controller} execute={vi.fn()} />);
    expect(markup).toContain('남은 맵 2개로 진행');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>밴픽 시작/);
  });

  it('밴픽 진행 중에는 운영자 취소만 표시하고 연결이 끊기면 잠근다', () => {
    const view = snapshot(); view.isOperator = true;
    const controller = { snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
    for (const phase of ['MAP_VOTING', 'MAP_PICKING', 'MAP_RESOLVED', 'HERO_VOTING'] as const) {
      view.phase = phase;
      const markup = render(<DraftOperatorActions controller={controller} execute={vi.fn()} />);
      expect(markup).toContain('밴픽 취소');
      expect(markup).not.toContain('내전 종료·방 닫기');
    }
    expect(render(<DraftOperatorActions controller={{ ...controller, connected: false }} execute={vi.fn()} />))
      .toMatch(/<button[^>]*disabled=""[^>]*>밴픽 취소/);
    expect(render(<DraftOperatorActions controller={{ ...controller, pending: true }} execute={vi.fn()} />))
      .toMatch(/<button[^>]*disabled=""[^>]*>밴픽 취소/);
    view.phase = 'HERO_VOTING'; view.isOperator = false;
    expect(render(<DraftOperatorActions controller={controller} execute={vi.fn()} />)).not.toContain('밴픽 취소');
  });

  it('대기실과 최종 결과에서는 운영자 방 닫기만 표시하고 마지막 경기 결과를 함께 기록할 수 있다', () => {
    const view = snapshot(); view.isOperator = true;
    const controller = { snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
    for (const phase of ['LOBBY', 'HERO_RESOLVED', 'COMPLETED'] as const) {
      view.phase = phase;
      const markup = render(<DraftOperatorActions controller={controller} execute={vi.fn()} />);
      expect(markup).toContain('내전 종료·방 닫기');
      expect(markup).not.toContain('밴픽 취소');
      expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*>내전 종료·방 닫기/);
    }
    view.phase = 'COMPLETED'; view.playStatus = 'PLAYING';
    let markup = render(<DraftOperatorActions controller={controller} execute={vi.fn()} />);
    expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*>내전 종료·방 닫기/);
    expect(markup).toContain('실제 마지막 경기가 끝났다면');
    view.isOperator = false;
    expect(render(<DraftOperatorActions controller={controller} execute={vi.fn()} />)).not.toContain('내전 종료·방 닫기');
    markup = render(<DraftRoomPanel controller={{ ...controller, roomClosed: true }} />);
    expect(markup).toContain('종료된 내전입니다');
    expect(markup).not.toContain('영웅 밴 투표'); expect(markup).not.toContain('다시 연결');
  });

  it('피어리스에서 제한된 영웅을 명시하고 선택 버튼을 비활성화한다', () => {
    const view = snapshot(); view.fearlessMode = 'SOFT'; view.fearlessExcludedHeroIds = ['ana'];
    const markup = render(<DraftSelection controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} />);
    expect(markup).toContain('소프트 피어리스');
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-label="아나 · 피어리스로 밴 불가"/);
    expect(markup).toMatch(/<button[^>]*aria-label="아나 · 피어리스로 밴 불가"[^>]*cursor-not-allowed/);
    expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*aria-label="D.Va"/);
  });

  it('운영자가 대기실에서 누적 밴 2회 제한을 선택할 수 있다', () => {
    const view = snapshot(); view.phase = 'LOBBY'; view.isOperator = true; view.fearlessMode = 'CUMULATIVE_TWO';
    const markup = render(<DraftOperatorActions controller={{ snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() }} execute={vi.fn()} />);
    expect(markup).toContain('value="CUMULATIVE_TWO" selected=""');
    expect(markup).toContain('누적 밴 2회 제한');
  });

  it('연결 문제를 우선 안내하고 이전 저장 알림을 숨긴다', () => {
    const controller = { snapshot: snapshot(), connected: false, reconnecting: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
    let markup = render(<DraftConnectionStatus controller={controller} notice="지난 저장 알림" />);
    expect(markup).toContain('다시 연결 중');
    expect(markup).not.toContain('지난 저장 알림');
    markup = render(<DraftConnectionStatus controller={{ ...controller, connectionReplaced: true }} notice="지난 저장 알림" />);
    expect(markup).toContain('다른 창에서 진행 중');
    expect(markup).not.toContain('다시 연결 중');
    expect(markup).not.toContain('지난 저장 알림');
  });

});


it('shows a landslide celebration only for the server-confirmed landslide result', () => {
  const view = snapshot(); view.phase = 'MAP_RESOLVED';
  view.mapResult = { ...view.mapResult!, method: 'LANDSLIDE', totals: { map: 9 }, selectedOption: 'map', rollDurationMs: 0 };
  expect(render(<DraftMapReveal snapshot={view} />)).toContain('압승');
  expect(render(<DraftMapReveal snapshot={view} />)).toContain('9표 · 7표 이상 차이');
  view.mapResult.method = 'POTG';
  expect(render(<DraftMapReveal snapshot={view} />)).not.toContain('압승');
});


it('keeps the map, sides and bans visible after applying settings and shows the previous result in the next lobby', () => {
  const view = snapshot(); view.phase = 'COMPLETED';
  let markup = render(<DraftGameSummary snapshot={view} />);
  expect(markup).toContain('1경기 확정 맵·밴'); expect(markup).toContain('왕의 길'); expect(markup).toContain('아나');
  view.phase = 'LOBBY'; view.gameIndex = 2;
  view.previousGame = { gameIndex: 1, map: view.mapResult!.map, firstAttackTeam: 'B', bans: view.heroes.slice(0, 1) };
  view.mapResult = null; view.heroResult = null;
  markup = render(<DraftGameSummary snapshot={view} />);
  expect(markup).toContain('직전 1경기 결과'); expect(markup).toContain('왕의 길'); expect(markup).toContain('아나');
  expect(markup).toContain('다음 경기의 맵·밴은 새로 선정');
});


it('automatically prepares lobby participants without a ready toggle', () => {
  const view = snapshot(); view.phase = 'LOBBY'; view.ballots = null; view.heroResult = null; view.mapResult = null;
  const controller = { snapshot: view, connected: true, pending: false, error: '', command: vi.fn(), reconnect: vi.fn() };
  const markup = render(<DraftRoomPanel controller={controller} />);
  expect(markup).toContain('입장 완료 · 자동 준비 상태');
  expect(markup).not.toContain('준비 취소'); expect(markup).not.toMatch(/<button[^>]*>준비 완료/);
});

 it('밴 결과 순차 공개 화면의 맵 요약에서 영웅 목록을 미리 공개하지 않는다', () => {
  const view = snapshot(); view.phase = 'HERO_RESOLVED';
  const markup = render(<DraftGameSummary snapshot={view} hideBans />);
  expect(markup).toContain('왕의 길');
  expect(markup).not.toContain('양 팀 공통 영웅 밴');
  expect(markup).not.toContain('/hero/test/ana.webp');
});
