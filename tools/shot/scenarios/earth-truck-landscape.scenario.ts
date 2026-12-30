import { EARTH, type Scenario } from './common.ts';

export const order = 1610.5;

export default {
	'earth-truck-landscape': {
		about:
			'All six lines at Lunk’s truck on a phone held sideways (#3439), after buying the first tank level',
		query: `${EARTH}&scout=off&shottruck=0`,
		steps: [{ frame: 70, tap: '#economy [data-item="tank"]' }],
		frame: 76,
		hud: true,
		device: 'phone-landscape'
	}
} satisfies Record<string, Scenario>;
