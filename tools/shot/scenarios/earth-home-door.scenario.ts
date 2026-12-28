import { EARTH, type Scenario } from './common.ts';

export const order = 1534;

export default {
	'earth-home-door': {
		about: 'The hand blaster fired in at a suburban home’s open doorway from 7 m off (#3498)',
		query: `${EARTH}&shotpilot=-22.93:0:9.6:0`,
		steps: [{ frame: 8, press: ['KeyZ'] }],
		frame: 16,
		hud: true
	}
} satisfies Record<string, Scenario>;
