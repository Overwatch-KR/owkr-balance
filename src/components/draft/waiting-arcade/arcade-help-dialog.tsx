import { useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ARCADE_CENTER_HIT_POINTS, ARCADE_CENTER_RATIO, ARCADE_DURATION_MS, ARCADE_HIT_POINTS, ARCADE_MISS_PENALTY, ARCADE_TIERS } from '#domain/draft';
import { getArcadeTierDistribution } from '@application/draft/arcade-api';
import { DraftOperatorDialog } from '../draft-operator-dialog';
import { ArcadeTierBadge } from './arcade-tier-badge';

const percentFormat = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumFractionDigits: 1 });

function TierDistribution({ roomCode }: { roomCode: string }) {
  const distribution = useQuery({
    queryKey: ['draft-arcade-distribution', roomCode],
    queryFn: ({ signal }) => getArcadeTierDistribution(roomCode, signal),
    retry: false,
  });
  const total = distribution.data?.reduce((sum, { count }) => sum + count, 0) ?? 0;
  return <>
    {distribution.isPending && <p role="status">불러오는 중…</p>}
    {distribution.isError && <div className="arcade-distribution-error">
      <p role="status">분포도를 불러오지 못했습니다.</p>
      <button type="button" className="btn-ghost min-h-11" onClick={() => void distribution.refetch()}>다시 불러오기</button>
    </div>}
    {distribution.data && <>
      <p className="arcade-distribution-total">전체 {total.toLocaleString('ko-KR')}명</p>
      <ul className="arcade-distribution-list" aria-label="티어별 인원과 비율">
        {distribution.data.slice().reverse().map(({ tier, count }) => {
          const share = total > 0 ? count / total : 0;
          return <li key={tier} data-tier={tier}>
            <ArcadeTierBadge tier={tier} />
            <span className="arcade-distribution-bar" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></span>
            <span className="arcade-distribution-count">{count.toLocaleString('ko-KR')}명</span>
            <span className="arcade-distribution-percent">{percentFormat.format(share)}</span>
          </li>;
        })}
      </ul>
    </>}
  </>;
}

const helpSections = [
  { id: 'guide', label: '플레이 가이드' },
  { id: 'scoring', label: '점수 제도' },
  { id: 'distribution', label: '티어 분포도' },
] as const;

type HelpSection = typeof helpSections[number]['id'];
const guideTargetStyle = { '--arcade-center-diameter': `${ARCADE_CENTER_RATIO * 100}%` } as CSSProperties;

export function ArcadeHelpDialog({ roomCode, initialSection, onClose }: {
  roomCode: string; initialSection: HelpSection; onClose: () => void;
}) {
  const [section, setSection] = useState(initialSection);
  return <DraftOperatorDialog title="미니게임 도움말" closeLabel="도움말 닫기" onClose={onClose} panelWidth="max-w-4xl">
    <nav className="arcade-help-nav" aria-label="도움말 항목">
      {helpSections.map(({ id, label }) => <button type="button" key={id} aria-pressed={section === id} onClick={() => setSection(id)}>
        {label}
      </button>)}
    </nav>
    <section className="arcade-help-body" key={section} tabIndex={0} aria-label={helpSections.find(item => item.id === section)?.label}>
      {section === 'distribution' && <TierDistribution roomCode={roomCode} />}
      {section === 'scoring' && <div className="arcade-help-copy">
        <dl className="arcade-help-scoring">
          <div><dt>중앙 명중</dt><dd>+{ARCADE_CENTER_HIT_POINTS}점</dd></div>
          <div><dt>바깥 원 명중</dt><dd>+{ARCADE_HIT_POINTS}점</dd></div>
          <div><dt>빗나감</dt><dd>−{ARCADE_MISS_PENALTY}점</dd></div>
        </dl>
        <p>연속으로 맞힐 때마다 보너스가 1점씩 늘어요. 빗나가거나 표적을 놓치면 콤보가 끊겨요.</p>
        <p>역대 최고점으로 티어와 순위를 정해요. 점수가 같으면 공동 순위예요.</p>
        <details className="arcade-help-thresholds">
          <summary tabIndex={0}>티어 기준 점수</summary>
          <dl>{ARCADE_TIERS.map(({ id, label, minimum }) => <div key={id}><dt>{label}</dt><dd>{minimum}점</dd></div>)}</dl>
        </details>
      </div>}
      {section === 'guide' && <div className="arcade-play-guide">
        <div className="arcade-guide-practice">
          <div className="arcade-guide-target" style={guideTargetStyle} aria-hidden="true">
            <span className="arcade-target"><span className="arcade-target-center" /></span>
          </div>
          <div className="arcade-guide-objective">
            <h3>{ARCADE_DURATION_MS / 1000}초 표적 잡기</h3>
            <div className="arcade-guide-points">
              <p>중앙 <strong>+{ARCADE_CENTER_HIT_POINTS}</strong></p>
              <p>바깥 원 <strong>+{ARCADE_HIT_POINTS}</strong></p>
            </div>
          </div>
        </div>
        <div className="arcade-guide-weapons">
          <figure>
            <img src="/draft-arcade/revolver.webp" alt="" width={144} height={56} />
            <figcaption><strong>리볼버</strong><span>빨간 조준점을 맞춰 클릭</span></figcaption>
          </figure>
          <figure>
            <img src="/draft-arcade/swatter.webp" alt="" width={144} height={56} />
            <figcaption><strong>파리채</strong><span>커서를 표적에 올려 클릭</span></figcaption>
          </figure>
        </div>
        <div className="arcade-guide-notes">
          <p>키보드 <kbd>방향키</kbd> 조준 · <kbd>스페이스</kbd> / <kbd>엔터</kbd> 공격</p>
          <p>팀 배정·투표가 시작되면 내전 화면으로 돌아가요.</p>
        </div>
      </div>}
    </section>
    <p className="arcade-help-contact">무기 추가 건의 및 기타 문의는 디스코드에서 <strong>상만</strong>에게 연락해 주세요.</p>
  </DraftOperatorDialog>;
}
