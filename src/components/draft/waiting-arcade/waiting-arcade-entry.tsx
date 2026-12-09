import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Gamepad2 } from 'lucide-react';

const WaitingArcadePage = lazy(() => import('./waiting-arcade-page').then(module => ({ default: module.WaitingArcadePage })));

export function WaitingArcadeButton({ onClick, className = 'btn-ghost min-h-11 text-sm' }: { onClick: () => void; className?: string }) {
  return <button type="button" className={className} onClick={onClick}>
    <Gamepad2 size={18} aria-hidden="true" /> 미니게임 하기
  </button>;
}

export function WaitingArcadeEntry({ roomCode, children }: {
  roomCode: string;
  children: (open: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!open) return children(() => setOpen(true));
  return <Suspense fallback={<main className="app-canvas grid min-h-dvh place-items-center">
    <p role="status" className="text-sm text-slate-300">미니게임을 여는 중…</p>
  </main>}>
    <WaitingArcadePage roomCode={roomCode} onExit={() => setOpen(false)} />
  </Suspense>;
}
