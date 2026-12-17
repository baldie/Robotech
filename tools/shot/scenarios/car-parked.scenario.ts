import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1070;

export default {
	'car-parked': {
		about: 'A parked van beside the pilot on foot, whole: the before of car-crushed (#1335)',
		// Van 145 of city 5, as drive-lawn; the pilot beside its driver's door.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		frameMs: 48,
		frame: 24,
		camera: 'pilot,9,~150,-22'
	}
} satisfies Record<string, Scenario>;
