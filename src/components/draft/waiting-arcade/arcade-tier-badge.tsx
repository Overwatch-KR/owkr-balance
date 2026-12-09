import { ARCADE_TIERS, type ArcadeTier } from '#domain/draft';
import { getTierImage } from '../../../utils/tier';

export function ArcadeTierBadge({ tier }: { tier: ArcadeTier }) {
  const image = getTierImage(tier.toUpperCase() as Uppercase<ArcadeTier>);
  const label = ARCADE_TIERS.find(entry => entry.id === tier)?.label;
  return <span className="arcade-tier-badge" data-tier={tier} title={label}>
    <img className="arcade-tier-mark" src={image} width={34} height={34} alt="" />
    <span className="arcade-tier-label">{label}</span>
  </span>;
}
