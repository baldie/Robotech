import { SHOT_CITY, GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 200;

export default {
	// A roof landing (#1630 review): `?at=landingroof` puts it slow just over a helipad
	// roof's edge; it sets down on the roof, taxis on, and at the far edge drops off into
	// flight under gravity rather than rolling on in mid-air at roof height.
	'landing-roof': {
		about:
			'The fighter set down on a helipad roof on its gear, taxiing toward the far edge (#1630 review)',
		query: `${SHOT_CITY}&at=landingroof`,
		frame: 30,
		steps: [GEAR_THROTTLE[0]!],
		camera: 'craft,35,~150,-30'
	}
} satisfies Record<string, Scenario>;
