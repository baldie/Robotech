import { SHOT_CITY, GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 210;

export default {
	'landing-roof-edge': {
		about:
			"Taxiing off the helipad roof's far edge: it drops into flight, never rolling on in mid-air (#1630 review)",
		query: `${SHOT_CITY}&at=landingroof`,
		frame: 104,
		steps: GEAR_THROTTLE,
		camera: 'craft,45,~150,-35'
	}
} satisfies Record<string, Scenario>;
