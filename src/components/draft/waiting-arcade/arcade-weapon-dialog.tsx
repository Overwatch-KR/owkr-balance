import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, Play, X } from 'lucide-react';
import { ARCADE_DURATION_MS, ARCADE_WEAPONS, type ArcadeWeapon } from '#domain/draft';

const weapons = {
  revolver: { label: '리볼버', description: '조준점을 맞춰 클릭' },
  swatter: { label: '파리채', description: '커서가 닿는 곳을 내려치기' },
};

export function ArcadeWeaponDialog({ initialWeapon, starting, issue, onStart, onClose }: {
  initialWeapon: ArcadeWeapon | null;
  starting: boolean;
  issue: string;
  onStart: (weapon: ArcadeWeapon, practice?: boolean) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialChoice = useRef<HTMLInputElement>(null);
  const [weapon, setWeapon] = useState(initialWeapon);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    initialChoice.current?.focus();
    return () => dialog.close();
  }, []);

  return <dialog ref={dialogRef} className="arcade-weapon-dialog" aria-labelledby={titleId} onCancel={event => {
    event.preventDefault();
    onClose();
  }}>
    <header className="arcade-weapon-heading">
      <h2 id={titleId}>무기 선택</h2>
      <button type="button" className="arcade-weapon-close" aria-label="무기 선택 닫기" onClick={onClose}><X size={19} aria-hidden="true" /></button>
    </header>
    <form onSubmit={event => {
      event.preventDefault();
      if (weapon && !starting) onStart(weapon);
    }}>
      <fieldset className="arcade-weapon-options" disabled={starting}>
        <legend className="sr-only">사용할 무기</legend>
        {ARCADE_WEAPONS.map((id, index) => <label key={id} className="arcade-weapon-choice" data-selected={weapon === id}>
          <input type="radio" className="sr-only" name="arcade-weapon" value={id} checked={weapon === id}
            ref={(initialWeapon ? id === initialWeapon : index === 0) ? initialChoice : undefined}
            aria-label={weapons[id].label} onChange={() => setWeapon(id)} />
          <span className="arcade-weapon-check" aria-hidden="true">{weapon === id && <Check size={13} />}</span>
          <img src={`/draft-arcade/${id}.webp`} alt="" draggable={false} />
          <strong>{weapons[id].label}</strong>
          <small>{weapons[id].description}</small>
        </label>)}
      </fieldset>
      {issue && <div className="arcade-game-message">
        <p role="alert">{issue}</p>
        <button type="button" className="btn-ghost min-h-11" disabled={!weapon || starting}
          onClick={() => { if (weapon) onStart(weapon, true); }}>연습 시작</button>
      </div>}
      <button type="submit" className="arcade-primary arcade-weapon-confirm" disabled={!weapon || starting}>
        <Play size={16} aria-hidden="true" /> {starting ? '연결 중…' : '이 무기로 시작'}
      </button>
      <p className="arcade-weapon-hint" role="status">
        {weapon ? `버튼을 누르면 ${ARCADE_DURATION_MS / 1000}초 도전이 시작돼요.` : '사용할 무기를 골라 주세요.'}
      </p>
    </form>
  </dialog>;
}
