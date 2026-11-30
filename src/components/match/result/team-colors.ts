import type { DraftTeam } from '#domain/draft';

const RED = {
    label: 'text-red-400',
    sideLabel: 'border-red-400/50 text-red-200/80',
    text: 'text-red-300',
    leftBorder: 'border-l-red-400',
    rightBorder: 'border-r-red-400',
    selected: 'bg-red-900/30 ring-red-500',
    focus: 'focus-visible:ring-red-400',
};

const BLUE = {
    label: 'text-blue-400',
    sideLabel: 'border-blue-400/50 text-blue-200/80',
    text: 'text-blue-300',
    leftBorder: 'border-l-blue-400',
    rightBorder: 'border-r-blue-400',
    selected: 'bg-blue-900/40 ring-blue-500',
    focus: 'focus-visible:ring-blue-400',
};

export function getMatchTeamColors(firstAttackTeam: DraftTeam | null = null) {
    return firstAttackTeam === 'B' ? { A: BLUE, B: RED } : { A: RED, B: BLUE };
}
