import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Crosshair, Trophy } from 'lucide-react';
import { ArcadeHelpDialog } from './arcade-help-dialog';
import { ArcadeLeaderboard } from './arcade-leaderboard';
import { WaitingArcadeGame } from './waiting-arcade-game';
import type { ArcadeRankChange } from '#domain/draft';
import './waiting-arcade.css';

export function WaitingArcadePage({ roomCode, onExit }: { roomCode: string; onExit: () => void }) {
  const [screen, setScreen] = useState<'play' | 'ranking'>('play');
  const [rankChange, setRankChange] = useState<ArcadeRankChange | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [roundBusy, setRoundBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const showRankChange = useCallback((change: ArcadeRankChange) => {
    setHelpOpen(false);
    setRankChange(change);
    setScreen('ranking');
  }, []);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [screen]);

  return <main className="arcade-page">
    <div className="arcade-shell">
      <header className="arcade-header">
        <button type="button" className="arcade-back" onClick={onExit}>
          <ArrowLeft size={17} aria-hidden="true" /> 대기실로
        </button>
        <nav className="arcade-nav" aria-label="미니게임 화면">
          <button type="button" aria-current={screen === 'play' ? 'page' : undefined} onClick={() => { setRankChange(null); setScreen('play'); }}>
            <Crosshair size={16} aria-hidden="true" /> 플레이
          </button>
          <button type="button" aria-current={screen === 'ranking' ? 'page' : undefined} disabled={roundBusy} onClick={() => setScreen('ranking')}>
            <Trophy size={16} aria-hidden="true" /> 전체 랭킹
          </button>
        </nav>
        <button type="button" className="arcade-help-button" aria-label="도움말" aria-haspopup="dialog"
          disabled={roundBusy} onClick={() => setHelpOpen(true)}>
          <BookOpen size={17} aria-hidden="true" /> <span>도움말</span>
        </button>
      </header>
      <div className="arcade-title">
        <h1 ref={heading} tabIndex={-1}>{screen === 'play' ? '점멸 표적 잡기' : '전체 랭킹'}</h1>
      </div>
      <div hidden={screen !== 'play'}>
        <WaitingArcadeGame roomCode={roomCode} active={screen === 'play'} onBusyChange={setRoundBusy} onRankChange={showRankChange} />
      </div>
      {screen === 'ranking' && <ArcadeLeaderboard key={rankChange ? `${rankChange.from}:${rankChange.to}` : 'ranking'} roomCode={roomCode} rankChange={rankChange} />}
      {helpOpen && <ArcadeHelpDialog roomCode={roomCode} initialSection={screen === 'play' ? 'guide' : 'distribution'} onClose={() => setHelpOpen(false)} />}
    </div>
  </main>;
}
