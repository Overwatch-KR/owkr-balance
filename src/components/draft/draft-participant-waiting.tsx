import { CheckCircle2, UserRoundX } from 'lucide-react';
import type { DraftParticipantAdmission } from '#domain/draft';
import { DiscordLoginButton } from '../common/discord-login-button';
import { DouMascot } from '../common/dou-mascot';
import { WaitingArcadeButton } from './waiting-arcade/waiting-arcade-entry';

/** @description 로그인된 계정의 명단 대기·제외 상태를 보여주며 팀 배정은 자동으로 다시 확인한다. */
export function DraftParticipantWaiting({ admission, error, login, onOpenArcade, pending = false }: {
  admission: DraftParticipantAdmission; error: string; pending?: boolean; login: () => void | Promise<void>; onOpenArcade?: () => void;
}) {
  const excluded = admission.status === 'EXCLUDED';
  return <section className="app-status-content mx-auto border-y border-slate-700 py-8 text-center" aria-labelledby="draft-waiting-title">
    <div className="mb-4 inline-flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 size={18} aria-hidden="true" />디스코드 로그인 완료 · {admission.displayName}</div>
    {excluded
      ? <UserRoundX size={36} className="mx-auto mb-4 text-amber-300" aria-hidden="true" />
      : <DouMascot variant="default" size={84} className="mx-auto mb-2" decorative />}
    <h2 id="draft-waiting-title" className="text-balance break-keep text-2xl font-semibold text-white">{excluded ? '이번 내전 명단에 포함되지 않았습니다' : '참가 명단 준비 중'}</h2>
    <p className="mt-2 break-keep text-sm leading-6 text-slate-300">{excluded
      ? '참여 예정이라면 운영자에게 명단을 확인해 주세요.'
      : '팀이 정해지면 자동으로 입장합니다.'}</p>
    <p className="mt-3 font-mono text-lg text-cyan-200">명단 등록 {admission.participantCount}/10명</p>
    {!excluded && <p className="mt-2 text-pretty break-keep text-sm leading-6 text-slate-400">티어를 아직 안 올렸다면 디스코드 내전 티어 채널에 남겨 주세요.</p>}
    {error && <p role="status" className="mt-4 text-sm text-amber-200">{error}</p>}
    <div className="draft-waiting-actions">
      {!excluded && !pending && !error && onOpenArcade && <WaitingArcadeButton className="draft-waiting-action draft-waiting-action-arcade" onClick={onOpenArcade} />}
      <DiscordLoginButton className="draft-waiting-action draft-waiting-action-discord" iconSize={18} disabled={pending} onClick={() => void login()}>
        {pending ? '디스코드 로그인으로 이동 중…' : '다른 디스코드 계정으로 로그인'}
      </DiscordLoginButton>
    </div>
  </section>;
}
