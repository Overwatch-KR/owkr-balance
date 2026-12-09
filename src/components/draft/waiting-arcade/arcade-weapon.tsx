import type { ArcadeWeapon as Weapon } from '#domain/draft';

const labels: Record<Weapon, string> = { revolver: '리볼버', swatter: '파리채' };

export function ArcadeWeapon({ weapon }: { weapon?: Weapon }) {
  if (!weapon) return <span className="arcade-weapon-missing">기록 없음</span>;
  return <span className="arcade-weapon-tag">
    <img src={`/draft-arcade/${weapon}.webp`} alt="" width={60} height={28} loading="lazy" />
    <span>{labels[weapon]}</span>
  </span>;
}
