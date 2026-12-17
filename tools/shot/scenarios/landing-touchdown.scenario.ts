import { SHOT_CITY, GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 180;

export default {
	'landing-touchdown': {
		about: 'The fighter touching down on its gear on the boulevard: no hit, the screech (#1513)',
		query: `${SHOT_CITY}&at=landing`,
		frame: 121,
		steps: GEAR_THROTTLE,
		camera: 'craft,24,~120,4'
	}
} satisfies Record<string, Scenario>;
