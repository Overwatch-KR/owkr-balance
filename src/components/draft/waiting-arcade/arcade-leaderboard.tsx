import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowUp, ChevronLeft, ChevronRight, Trophy, UserRound } from 'lucide-react';
import { getArcadeRanking } from '@application/draft/arcade-api';
import { ARCADE_RANK_PAGE_SIZE as PAGE_SIZE, type ArcadeRankChange, type ArcadeRankEntry } from '#domain/draft';
import { ArcadeWeapon } from './arcade-weapon';
import { ArcadeTierBadge } from './arcade-tier-badge';

function ArcadeProfile({ entry }: { entry: ArcadeRankEntry }) {
  return <span className="arcade-profile">
    <span className="arcade-avatar" aria-hidden="true">
      <UserRound size={19} />
      {entry.avatarUrl && <img key={entry.avatarUrl} src={entry.avatarUrl} alt="" width={40} height={40} loading="lazy"
        onError={event => { event.currentTarget.hidden = true; }} />}
    </span>
    <span className="arcade-player-name" title={entry.displayName}>{entry.displayName}</span>
  </span>;
}

export function ArcadeLeaderboard({ roomCode, rankChange }: { roomCode: string; rankChange: ArcadeRankChange | null }) {
  const changeOffset = rankChange ? Math.floor((rankChange.to - 1) / PAGE_SIZE) * PAGE_SIZE : 0;
  const [selectedOffset, setOffset] = useState<number | null>(null);
  const offset = selectedOffset ?? changeOffset;
  const myRow = useRef<HTMLTableRowElement>(null);
  const myCard = useRef<HTMLDivElement>(null);
  const animatedChange = useRef<ArcadeRankChange | null>(null);
  const ranking = useQuery({
    queryKey: ['draft-arcade-ranking', roomCode, offset],
    queryFn: ({ signal }) => getArcadeRanking(roomCode, offset, signal),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const { data } = ranking;
  const mine = data?.mine;

  useEffect(() => {
    if (!rankChange || !data || ranking.isPlaceholderData || offset !== changeOffset || animatedChange.current === rankChange) return;
    const frame = window.requestAnimationFrame(() => {
      const row = myRow.current;
      const target = row ?? myCard.current;
      if (!target) return;
      animatedChange.current = rankChange;
      row?.scrollIntoView({ block: 'nearest' });
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

      const raisedRows = rankChange.from === null ? 1 : Math.min(4, rankChange.from - rankChange.to);
      const nextRows = row ? Array.from(row.parentElement?.children ?? []).slice(row.sectionRowIndex + 1, row.sectionRowIndex + 1 + raisedRows) : [];
      const rowHeight = row?.getBoundingClientRect().height ?? 0;
      const distance = Math.max(24, nextRows.length * rowHeight);
      const timing = { duration: 700, easing: 'cubic-bezier(.22,.8,.24,1)' };
      target.animate([
        { transform: `translateY(${distance}px)`, opacity: .25 },
        { transform: 'translateY(0)', opacity: 1 },
      ], timing);
      for (const displaced of nextRows) {
        displaced.animate([{ transform: `translateY(-${rowHeight}px)` }, { transform: 'translateY(0)' }], timing);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [changeOffset, data, offset, rankChange, ranking.isPlaceholderData]);
  return <section className="arcade-rank" aria-label="전체 최고점">
    {mine ? <div className="arcade-rank-self" ref={myCard}>
      <div className="arcade-rank-self-player">
        <ArcadeProfile entry={mine} />
        <h2>내 기록</h2>
      </div>
      <div className="arcade-rank-standing">
        <ArcadeTierBadge tier={mine.tier} />
        <strong className="arcade-best-score">{mine.score.toLocaleString('ko-KR')}점</strong>
      </div>
      <dl className="arcade-record-stats">
        <div><dt>순위</dt><dd>{mine.rank}위</dd></div>
      </dl>
      {rankChange && <div className="arcade-rank-gain" role="status">
        {rankChange.from === null ? <><Trophy size={16} aria-hidden="true" /> 첫 랭킹 <strong>{rankChange.to}위</strong></> : <>
          <span className="arcade-rank-gain-from">{rankChange.from}위에서</span>
          <ArrowUp size={16} aria-hidden="true" />
          <strong>{rankChange.to}위</strong>
          <span>{rankChange.from - rankChange.to}계단 상승</span>
        </>}
      </div>}
    </div> : data && <div className="arcade-rank-self"><p>내 기록 없음</p></div>}
    {ranking.isPending && <p className="arcade-rank-message" role="status">불러오는 중…</p>}
    {ranking.isError && <div className="arcade-rank-message">
      <p role="status">랭킹을 불러오지 못했습니다.</p>
      <button type="button" className="btn-ghost min-h-11" onClick={() => void ranking.refetch()}>다시 불러오기</button>
    </div>}
    {data && data.total === 0 && <p className="arcade-rank-message">등록된 기록 없음</p>}
    {data && data.total > 0 && <>
      <table className="arcade-rank-table" aria-label="전체 최고점 목록" aria-busy={ranking.isPlaceholderData}>
        <thead><tr><th scope="col">순위</th><th scope="col">참가자</th><th scope="col">사용 무기</th><th scope="col"><span className="arcade-rank-standing"><span>티어</span><span>최고점</span></span></th></tr></thead>
        <tbody>{data.entries.map((entry, index) => <tr key={offset + index} ref={entry.isYou ? myRow : undefined} data-you={entry.isYou}>
          <td><span className="arcade-rank-number" data-top={entry.rank <= 3 ? entry.rank : undefined}>{entry.rank}</span></td>
          <th scope="row"><ArcadeProfile entry={entry} />{entry.isYou && <small className="arcade-rank-you">나</small>}</th>
          <td><ArcadeWeapon weapon={entry.weapon} /></td>
          <td><span className="arcade-rank-standing">
            <ArcadeTierBadge tier={entry.tier} />
            <strong className="arcade-best-score">{entry.score?.toLocaleString('ko-KR') ?? '—'}</strong>
          </span></td>
        </tr>)}</tbody>
      </table>
      {data.total > PAGE_SIZE && <div className="arcade-rank-pages">
        <button type="button" disabled={offset === 0 || ranking.isPlaceholderData} className="btn-ghost min-h-11"
          onClick={() => setOffset(offset - PAGE_SIZE)}><ChevronLeft size={16} aria-hidden="true" /> 이전</button>
        <span>{Math.floor(offset / PAGE_SIZE) + 1} / {Math.ceil(data.total / PAGE_SIZE)}</span>
        <button type="button" disabled={offset + PAGE_SIZE >= data.total || ranking.isPlaceholderData} className="btn-ghost min-h-11"
          onClick={() => setOffset(offset + PAGE_SIZE)}>다음 <ChevronRight size={16} aria-hidden="true" /></button>
      </div>}
    </>}
  </section>;
}
