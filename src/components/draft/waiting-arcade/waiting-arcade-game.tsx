import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { AudioLines, Play, VolumeX, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ARCADE_CENTER_RATIO, ARCADE_DURATION_MS, ARCADE_TARGET_DIAMETER, advanceArcadeRound, applyArcadeShot,
  betterArcadeRecord, createArcadeRound, getArcadeRecord, getArcadeTierProgress,
  type ArcadeFrame, type ArcadeRankChange, type ArcadeRankEntry, type ArcadePoint, type ArcadeRecord, type ArcadeRound, type ArcadeShot, type ArcadeWeapon as Weapon,
} from '#domain/draft';
import { finishRankedArcade, startRankedArcade } from '@application/draft/arcade-api';
import { ARCADE_AUDIO_FILES, createDraftAudio, type DraftSound } from '@application/draft/draft-audio';
import { readDraftVolume } from '@application/draft/draft-audio-preferences';
import { ArcadeTierBadge } from './arcade-tier-badge';
import { ArcadeWeaponDialog } from './arcade-weapon-dialog';

const BEST_STORAGE_KEY = 'owkr:draft-arcade-best:v3';
const emptyRecord: ArcadeRecord = { score: 0 };
const center = { x: .5, y: .5 };
const arcadeSounds = Object.keys(ARCADE_AUDIO_FILES) as DraftSound[];
const boardStyle = {
  '--arcade-target-diameter': `${ARCADE_TARGET_DIAMETER * 100}%`,
  '--arcade-center-diameter': `${ARCADE_CENTER_RATIO * 100}%`,
} as CSSProperties;

function readBest(): ArcadeRecord {
  try {
    const value = JSON.parse(window.localStorage.getItem(BEST_STORAGE_KEY) ?? 'null') as Partial<ArcadeRecord> | null;
    if (typeof value?.score === 'number' && Number.isSafeInteger(value.score) && value.score >= 0) {
      return { score: value.score };
    }
  } catch {
    // Browser storage may be blocked or contain an invalid entry.
  }
  return emptyRecord;
}

function saveBest(result: ArcadeRecord): ArcadeRecord {
  const best = betterArcadeRecord(readBest(), result);
  try {
    window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(best));
  } catch {
    // Keep the completed score visible if browser storage is unavailable.
  }
  return best;
}

function place(point: ArcadePoint) {
  return { left: `${point.x * 100}%`, top: `${point.y * 100}%` };
}

function BlinkTrail({ from, to }: { from: ArcadePoint; to: ArcadePoint }) {
  const x = to.x - from.x;
  const y = (to.y - from.y) * 10 / 16;
  return <span aria-hidden="true" className="arcade-blink-trail" style={{
    ...place(from), width: `${Math.hypot(x, y) * 100}%`, transform: `rotate(${Math.atan2(y, x)}rad)`,
  }} />;
}

function effectAnimation(image: HTMLImageElement, weapon: Weapon) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  image.getAnimations().forEach(animation => animation.cancel());
  image.animate(weapon === 'revolver'
    ? [{ transform: 'translateX(0)' }, { transform: 'translateX(-9px) rotate(-7deg)', offset: .2 }, { transform: 'translateX(0)' }]
    : [{ transform: 'rotate(-21deg)' }, { transform: 'rotate(2deg) scale(.91)', offset: .24 }, { transform: 'rotate(-21deg)' }],
  { duration: weapon === 'revolver' ? 150 : 205, easing: 'ease-out' });
}

interface LiveRun {
  weapon: Weapon;
  startedAt: number;
  round: ArcadeRound;
  ticket: string | null;
  shots: ArcadeShot[];
}

type Shot = { id: number; position: ArcadePoint; delta: number; centerHit: boolean };

/** @description 10초 동안 보이는 표적을 클릭하며 완주한 판만 이 브라우저에 기록한다. */
export function WaitingArcadeGame({ roomCode, active, onBusyChange, onRankChange }: {
  roomCode: string; active: boolean; onBusyChange: (busy: boolean) => void; onRankChange: (change: ArcadeRankChange) => void;
}) {
  const queryClient = useQueryClient();
  const [audio] = useState(createDraftAudio);
  const [muted, setMuted] = useState(() => readDraftVolume() === 0);
  const [lastWeapon, setLastWeapon] = useState<Weapon | null>(null);
  const [weaponDialogOpen, setWeaponDialogOpen] = useState(false);
  const [best, setBest] = useState(readBest);
  const [result, setResult] = useState<ArcadeRecord | null>(null);
  const [rankedBest, setRankedBest] = useState<ArcadeRankEntry | null>(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [shot, setShot] = useState<Shot | null>(null);
  const [run, setRun] = useState<LiveRun | null>(null);
  const [frame, setFrame] = useState<ArcadeFrame | null>(null);
  const [starting, setStarting] = useState(false);
  const [startIssue, setStartIssue] = useState('');
  const [upload, setUpload] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const timeBarRef = useRef<HTMLSpanElement>(null);
  const timeTextRef = useRef<HTMLSpanElement>(null);
  const boardRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const weaponRef = useRef<HTMLImageElement>(null);
  const aimRef = useRef(center);
  const activeRef = useRef<LiveRun | null>(null);
  const startRequest = useRef<AbortController | null>(null);
  const completedRanked = useRef<{ ticket: string; shots: ArcadeShot[] } | null>(null);

  useEffect(() => () => {
    const request = startRequest.current;
    startRequest.current = null;
    request?.abort();
    audio.dispose();
  }, [audio]);

  const submitRecord = useCallback(async (ticket: string, shots: ArcadeShot[]) => {
    setUpload('saving');
    try {
      const saved = await finishRankedArcade(roomCode, ticket, shots);
      setResult(saved.record);
      setScore(saved.record.score);
      setRankedBest(saved.ranking.mine);
      queryClient.setQueryData(['draft-arcade-ranking', roomCode, 0], saved.ranking);
      void queryClient.invalidateQueries({ queryKey: ['draft-arcade-ranking'] });
      setUpload('saved');
      if (saved.rankChange && saved.rankChange.to === saved.ranking.mine?.rank) onRankChange(saved.rankChange);
    } catch {
      setUpload('failed');
    }
  }, [onRankChange, queryClient, roomCode]);

  useEffect(() => {
    if (!run) return;
    boardRef.current?.scrollIntoView({ block: 'nearest' });
    boardRef.current?.focus({ preventScroll: true });
    let request = 0;
    let previous: ArcadeFrame | null = null;
    let shownTenths = ARCADE_DURATION_MS / 100;
    function tick(now: number) {
      if (!run) return;
      const elapsed = Math.max(0, Math.floor(now - run.startedAt));
      const left = Math.max(0, ARCADE_DURATION_MS - elapsed);
      const tenths = Math.ceil(left / 100);
      if (timeBarRef.current) timeBarRef.current.style.transform = `scaleX(${left / ARCADE_DURATION_MS})`;
      if (tenths !== shownTenths && timeTextRef.current) {
        timeTextRef.current.textContent = (tenths / 10).toFixed(1);
        shownTenths = tenths;
      }
      const previousCombo = run.round.combo;
      const next = advanceArcadeRound(run.round, elapsed);
      if (!next) {
        activeRef.current = null;
        onBusyChange(false);
        const completed = getArcadeRecord(run.round);
        const savedBest = saveBest(completed);
        setBest(current => betterArcadeRecord(current, savedBest));
        setResult(completed);
        setFrame(null);
        setRun(null);
        audio.stop('click');
        void audio.play('arcadeFinish', 'result', { volume: .38 });
        if (run.ticket) {
          completedRanked.current = { ticket: run.ticket, shots: run.shots };
          void submitRecord(run.ticket, run.shots);
        }
        return;
      }
      if (previousCombo !== run.round.combo) setCombo(run.round.combo);
      if (!previous || next.index !== previous.index || next.remaining !== previous.remaining
        || next.target !== previous.target || next.trail !== previous.trail) {
        setFrame(next);
        previous = next;
      }
      request = window.requestAnimationFrame(tick);
    }
    request = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(request);
  }, [audio, onBusyChange, run, submitRecord]);

  useEffect(() => {
    if (active && !run && !weaponDialogOpen && upload !== 'saving') startRef.current?.focus({ preventScroll: true });
  }, [active, result, run, upload, weaponDialogOpen]);

  function moveAim(point: ArcadePoint) {
    const board = boardRef.current;
    if (!board) return;
    aimRef.current = point;
    const x = point.x * board.clientWidth;
    const y = point.y * board.clientHeight;
    const angle = Math.atan2(y - board.clientHeight * .96, x - board.clientWidth * .14) + .21;
    board.style.setProperty('--arcade-x', `${point.x * 100}%`);
    board.style.setProperty('--arcade-y', `${point.y * 100}%`);
    board.style.setProperty('--arcade-angle', `${angle}rad`);
    board.dataset.aimVisible = 'true';
  }

  function shoot() {
    const active = activeRef.current;
    if (!active) return;
    const event = { ...aimRef.current, at: Math.floor(performance.now() - active.startedAt) };
    const next = applyArcadeShot(active.round, event);
    if (!next) return;
    if (active.ticket) active.shots.push(event);
    if (weaponRef.current) effectAnimation(weaponRef.current, active.weapon);
    void audio.play(active.weapon === 'revolver' ? 'arcadeRevolver' : 'arcadeSwatter', 'click', { volume: .38 });
    void audio.play(next.delta > 0 ? 'arcadeHit' : 'arcadeMiss', 'result', { volume: next.delta > 0 ? .29 : .19 });
    setShot(previous => ({ id: (previous?.id ?? 0) + 1, delta: next.delta, centerHit: next.centerHit, position: { x: event.x, y: event.y } }));
    setScore(active.round.score);
    setCombo(active.round.combo);
    setFrame(next.frame);
  }

  function handlePointer(event: PointerEvent<HTMLButtonElement>, fire: boolean) {
    if (!activeRef.current) return;
    const board = event.currentTarget;
    const bounds = board.getBoundingClientRect();
    const clamp = (value: number) => Math.max(0, Math.min(1, value));
    moveAim({
      x: clamp((event.clientX - bounds.left - board.clientLeft) / board.clientWidth),
      y: clamp((event.clientY - bounds.top - board.clientTop) / board.clientHeight),
    });
    if (fire && event.button === 0 && event.isPrimary) shoot();
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!activeRef.current) return;
    const { x, y } = aimRef.current;
    const offsets: Record<string, ArcadePoint> = {
      ArrowUp: { x: 0, y: -.06 }, ArrowDown: { x: 0, y: .06 },
      ArrowLeft: { x: -.04, y: 0 }, ArrowRight: { x: .04, y: 0 },
    };
    const offset = offsets[event.key];
    if (offset) {
      event.preventDefault();
      const clamp = (value: number) => Math.max(0, Math.min(1, value));
      moveAim({ x: clamp(x + offset.x), y: clamp(y + offset.y) });
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) shoot();
    }
  }

  function prepareAudio() {
    audio.setVolume(readDraftVolume() || .5);
    audio.setEnabled(true);
    void audio.unlock();
    void audio.preload(arcadeSounds);
  }

  function closeWeaponDialog() {
    const request = startRequest.current;
    if (request) {
      startRequest.current = null;
      request.abort();
      setStarting(false);
      onBusyChange(false);
    }
    setStartIssue('');
    setWeaponDialogOpen(false);
  }

  async function start(weapon: Weapon, practice = false) {
    if (activeRef.current || startRequest.current || upload === 'saving') return;
    if (!muted) prepareAudio();
    onBusyChange(true);
    setStartIssue('');
    let seed = crypto.getRandomValues(new Uint32Array(1))[0];
    let ticket: string | null = null;
    let centerBonus = practice;
    if (!practice) {
      const request = new AbortController();
      startRequest.current = request;
      const timeout = window.setTimeout(() => request.abort(), 12_000);
      setStarting(true);
      try {
        const ranked = await startRankedArcade(roomCode, weapon, request.signal);
        if (request.signal.aborted) throw new Error('요청이 취소되었습니다.');
        ({ seed, ticket } = ranked);
        centerBonus = ranked.scoring === 2;
      } catch {
        if (startRequest.current === request) {
          onBusyChange(false);
          setStartIssue('도전을 시작하지 못했어요.');
        }
        return;
      } finally {
        window.clearTimeout(timeout);
        if (startRequest.current === request) {
          startRequest.current = null;
          setStarting(false);
        }
      }
    }
    const next: LiveRun = { weapon, startedAt: performance.now(), round: createArcadeRound(seed, centerBonus), ticket, shots: [] };
    activeRef.current = next;
    setLastWeapon(weapon);
    setWeaponDialogOpen(false);
    setRun(next);
    setFrame(advanceArcadeRound(next.round, 0));
    setScore(0);
    setCombo(0);
    setShot(null);
    setResult(null);
    setRankedBest(null);
    setUpload('idle');
    completedRanked.current = null;
    aimRef.current = center;
  }

  const soundButton = <button type="button" className="arcade-sound" aria-label="미니게임 효과음"
    title={muted ? '효과음 켜기' : '효과음 끄기'} aria-pressed={!muted} onClick={() => {
      setMuted(!muted);
      if (muted) prepareAudio(); else audio.setEnabled(false);
    }}>
    {muted ? <VolumeX size={19} aria-hidden="true" /> : <AudioLines size={19} aria-hidden="true" />}
  </button>;
  const remaining = frame?.remaining ?? 10;
  const visibleTarget = frame?.target;

  return <section className="arcade-game" aria-label="점멸 표적 게임">
    {run ? <div className="arcade-hud" data-urgent={remaining <= 3}>
      <dl className="arcade-stats">
        <div><dt>남은 시간</dt><dd><span ref={timeTextRef}>10.0</span><small>초</small></dd></div>
        <div><dt>점수</dt><dd>{score}</dd></div>
        <div><dt>콤보</dt><dd>×{combo}</dd></div>
      </dl>
      {soundButton}
      <span ref={timeBarRef} aria-hidden="true" className="arcade-time-left" />
    </div> : <div className="arcade-standby-sound">{soundButton}</div>}
    {run ? <>
      <p id="waiting-arcade-keyboard" className="sr-only">방향키로 조준하고 스페이스나 엔터로 공격합니다.</p>
      <button type="button" className="waiting-arcade-board arcade-board-live" ref={boardRef} style={boardStyle} aria-label="점멸 표적 판" aria-describedby="waiting-arcade-keyboard"
        onPointerMove={event => handlePointer(event, false)} onPointerDown={event => handlePointer(event, true)}
        onPointerLeave={event => { delete event.currentTarget.dataset.aimVisible; }} onKeyDown={handleKey}>
        {visibleTarget && frame?.trail && <BlinkTrail from={frame.trail} to={visibleTarget} />}
        {visibleTarget && <span aria-hidden="true" className="arcade-target" style={place(visibleTarget)}>
          <span className="arcade-target-center" />
        </span>}
        <span className={`arcade-weapon arcade-weapon-${run.weapon}`} aria-hidden="true">
          <img ref={weaponRef} src={`/draft-arcade/${run.weapon}.webp`} alt="" draggable={false} />
        </span>
        <span className={`arcade-aim arcade-aim-${run.weapon}`} aria-hidden="true" />
        {shot && <span key={shot.id} aria-hidden="true" className="arcade-impact" data-hit={shot.delta > 0} data-center={shot.centerHit} style={place(shot.position)} />}
        {shot && <span key={`points-${shot.id}`} aria-hidden="true" className="arcade-impact-score" data-hit={shot.delta > 0} data-center={shot.centerHit} style={place({
          x: Math.max(.16, Math.min(.84, shot.position.x)),
          y: Math.max(.24, shot.position.y),
        })}>{shot.delta > 0 ? `+${shot.delta}` : shot.delta < 0 ? `−${-shot.delta}` : '빗나감'}</span>}
      </button>
      <p className="sr-only" role="status">
        {shot === null ? '' : shot.delta > 0 ? `${shot.centerHit ? '중앙 명중' : '명중'} +${shot.delta}점` : shot.delta < 0 ? `빗나감 −${-shot.delta}점` : '빗나감 · 0점 유지'}
      </p>
    </> : result ? <div className="waiting-arcade-board arcade-result">
      <div className="arcade-result-content">
        <div className="arcade-result-tier" role="status">
          <h2>내 티어</h2>
          <ArcadeTierBadge tier={getArcadeTierProgress((rankedBest ?? best).score).current.id} />
          <p className="arcade-result-score">이번 점수 <strong>{result.score.toLocaleString('ko-KR')}점</strong></p>
        </div>
        <button type="button" className="arcade-primary" ref={startRef} disabled={upload === 'saving'} aria-haspopup="dialog"
          onClick={() => setWeaponDialogOpen(true)}><RotateCcw size={17} aria-hidden="true" /> 다시 도전</button>
        {upload === 'saving' && <p role="status">저장 중…</p>}
      </div>
    </div> : <div className="waiting-arcade-board arcade-board-preview" style={boardStyle} aria-hidden="true">
      <span className="arcade-preview-trace" />
      <span className="arcade-target arcade-preview-target">
        <span className="arcade-target-center" />
      </span>
    </div>}
    {!run && !result && <button type="button" className="arcade-primary arcade-launch" ref={startRef} aria-haspopup="dialog"
      onClick={() => setWeaponDialogOpen(true)}>
      <Play size={18} aria-hidden="true" /> 시작하기
    </button>}
    {weaponDialogOpen && <ArcadeWeaponDialog initialWeapon={lastWeapon} starting={starting} issue={startIssue}
      onStart={(weapon, practice) => void start(weapon, practice)} onClose={closeWeaponDialog} />}
    {upload === 'failed' && <div className="arcade-game-message">
      <p role="alert">기록 저장 실패</p>
      <button type="button" className="btn-ghost min-h-11" onClick={() => {
        const completed = completedRanked.current;
        if (completed) void submitRecord(completed.ticket, completed.shots);
      }}>기록 다시 저장</button>
    </div>}
  </section>;
}
