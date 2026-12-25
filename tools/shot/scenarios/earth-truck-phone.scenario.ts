import { EARTH, type Scenario } from './common.ts';

export const order = 1610;

export default {
	'earth-truck-phone': {
		about: 'A bigger tank bought at a truck (#2903) on a phone, with a tap on its line',
		query: `${EARTH}&scout=off&shottruck=0`,
		steps: [{ frame: 70, tap: '#economy [data-item="tank"]' }],
		frame: 76,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
