import { EARTH, type Scenario } from './common.ts';

export const order = 1535;

export default {
	'earth-home-roof': {
		about:
			'The hand blaster fired down through a suburban home’s missing roof from 3 m off its lot, on the way down from high beside it (#3544)',
		query: `${EARTH}&scout=off&shotpilot=-65.4:10:25.6:90`,
		steps: [
			{ frame: 3, mouse: { x: 0.5, y: 0.3 } },
			{ frame: 5, mouse: { x: 0.5, y: 0.7 } },
			{ frame: 24, press: ['KeyZ'] }
		],
		frame: 32,
		hud: true
	}
} satisfies Record<string, Scenario>;
