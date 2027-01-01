import { EARTH, type Scenario } from './common.ts';

export const order = 1611.1;

export default {
	'earth-truck-wave': {
		about: 'The hint by a shut truck during a wave (#4165): come back between waves',
		query: `${EARTH}&at=chase&wave=2&shottruck=0`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
