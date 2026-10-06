import type { Side } from '../../kernel/model/types';

export const TEAM_COLOR: Record<Side, string> = { home: '#FC6719', away: '#3FD7FF' };

/** How a rider rode, as the replay shows it: leading a group (the tracking card, the timeline's hatched stretches), on a wheel, alone. */
export const RIDING_COLOR = { leading: '#7DD3FC', sheltered: '#4ADE80', solo: '#B79CFF' } as const;
