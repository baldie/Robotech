import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1160;

export default {
	'car-get-in': {
		about:
			'Beside a parked van on foot, Drivable cars on (#1383): the car\'s prompt reads "Get in (F)", the Use\'s glyph, never Drive',
		// Van 145 of city 5, as drive-lawn; the pilot beside its driver's door.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		frame: 8,
		hud: true
	}
} satisfies Record<string, Scenario>;
