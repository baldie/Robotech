import { EARTH, type Scenario } from './common.ts';

export const order = 1530;

export default {
	'earth-blaster': {
		about:
			'The hand blaster (#2896): shooting out a ground-floor window of the Earth town, its sight and its heat',
		query: `${EARTH}&shotpilot=-135.7:0:-6.6:180`,
		steps: [{ frame: 8, press: ['KeyZ'] }],
		frame: 11,
		hud: true
	}
} satisfies Record<string, Scenario>;
