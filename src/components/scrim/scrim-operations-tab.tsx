import {
    Copy,
    ExternalLink,
    LoaderCircle,
    TimerReset,
} from 'lucide-react';
import type {
    PublicParticipationKind,
    PublicParticipationLink,
    ScrimRecord,
} from '../../../domains/scrim/shared/public';

interface LinkControlCardProps {
    kind: PublicParticipationKind;
    link?: PublicParticipationLink;
    onAction: (action: string, payload?: Record<string, unknown>) => void;
    onCopy: (kind: PublicParticipationKind) => void;
    pendingActionKey: string;
    satisfactionExpiresAt?: number;
}

function LinkControlCard({
    kind,
    link,
    onAction,
    onCopy,
    pendingActionKey,
    satisfactionExpiresAt,
}: LinkControlCardProps) {
    const title = kind === 'vote' ? '이전 영웅 밴 투표 링크' : '만족도 조사 링크';
    const href = link ? `${window.location.origin}/participate/${link.token}` : '';
    const isDeactivating = pendingActionKey === `deactivateLink:${kind}`;

    return (
        <section className="border-l-2 border-slate-700 bg-slate-950/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="font-semibold text-white">{title}</h3>
                    <p className={`mt-1 text-xs ${link?.active ? 'text-emerald-300' : 'text-slate-400'}`}>
                        {link?.active ? '활성화된 링크' : '비활성화된 내전 링크'}
                    </p>
                </div>
                <span className={`rounded-sm border px-2 py-1 text-xs font-medium ${
                    link?.active
                        ? 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}>
                    {link?.active ? '활성' : '비활성'}
                </span>
            </div>

            {!link?.active && kind === 'satisfaction' ? (
                <button
                    type="button"
                    className="btn-primary mt-4 w-full"
                    onClick={() => onAction('activateLink', { kind, regenerate: !link })}
                >
                    {link ? '링크 다시 활성화' : '링크 생성'}
                </button>
            ) : null}

            {kind === 'satisfaction' && satisfactionExpiresAt ? (
                <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5">
                    <p className="text-xs text-slate-400">현재 응답 마감</p>
                    <p className="mt-0.5 text-sm font-medium text-slate-200">
                        {new Date(satisfactionExpiresAt).toLocaleString('ko-KR', {
                            timeZone: 'Asia/Seoul',
                        })}
                    </p>
                    <button
                        type="button"
                        className="btn-ghost mt-3 w-full"
                        onClick={() => onAction('extendSatisfaction')}
                    >
                        <TimerReset size={15} className="mr-1 inline" />응답 기간 24시간 연장
                    </button>
                </div>
            ) : null}

            {link?.active ? (
                <div className="mt-4 grid grid-cols-2 gap-2">
                    <button type="button" className="btn-ghost w-full" onClick={() => onCopy(kind)}>
                        <Copy size={15} className="mr-1 inline" />링크 복사
                    </button>
                    <a className="btn-ghost w-full text-center" href={href} target="_blank" rel="noreferrer">
                        <ExternalLink size={15} className="mr-1 inline" />열기
                    </a>
                    <button
                        type="button"
                        className="btn-danger w-full"
                        disabled={isDeactivating}
                        onClick={() => onAction('deactivateLink', { kind })}
                    >
                        {isDeactivating ? (
                            <>
                                <LoaderCircle size={15} className="mr-1 inline animate-spin" aria-hidden="true" />
                                비활성화 중
                            </>
                        ) : '링크 비활성화'}
                    </button>
                    {kind === 'satisfaction' && <button
                        type="button"
                        className="btn-ghost w-full"
                        onClick={() => onAction('activateLink', { kind, regenerate: true })}
                    >
                        새 링크 생성
                    </button>}
                </div>
            ) : null}
        </section>
    );
}

interface ScrimOperationsTabProps {
    onAction: (action: string, payload?: Record<string, unknown>) => void;
    onCopy: (kind: PublicParticipationKind) => void;
    pendingActionKey: string;
    scrim: ScrimRecord;
}

/**
 * @description 만족도 조사와 이미 발급된 이전 영웅 밴 투표 링크를 관리한다.
 */
export function ScrimOperationsTab({
    onAction,
    onCopy,
    pendingActionKey,
    scrim,
}: ScrimOperationsTabProps) {
    return (
        <section className="card" role="tabpanel" id="scrim-panel-operations" aria-labelledby="scrim-tab-operations">
            <h2 className="text-lg font-semibold text-white">운영 및 참여 링크</h2>
            <p className="mt-1 text-sm text-slate-400">새 영웅 밴은 실시간 밴픽에서 진행합니다.</p>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
                {scrim.publicLinks?.vote && <LinkControlCard
                    kind="vote"
                    link={scrim.publicLinks?.vote}
                    onAction={onAction}
                    onCopy={onCopy}
                    pendingActionKey={pendingActionKey}
                />}
                <LinkControlCard
                    kind="satisfaction"
                    link={scrim.publicLinks?.satisfaction}
                    satisfactionExpiresAt={scrim.satisfactionExpiresAt}
                    onAction={onAction}
                    onCopy={onCopy}
                    pendingActionKey={pendingActionKey}
                />
            </div>
            {Boolean(scrim.voteOpenedAt) && !scrim.voteClosedAt && (
                <button type="button" className="btn-ghost mt-4" disabled={pendingActionKey === 'closeVote:'}
                    onClick={() => onAction('closeVote')}>이전 투표 마감</button>
            )}
        </section>
    );
}
