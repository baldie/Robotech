import { EARTH, type Scenario } from './common.ts';

export const order = 1611.1;

export default {
	'earth-lull-phone': {
		about:
			'The lull between waves on Earth (#4229) on an upright phone: the countdown and the wave pips clear of the buttons and the radar',
		query: `${EARTH}&at=chase&wave=lull&shottruck=0`,
		frame: 90,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
