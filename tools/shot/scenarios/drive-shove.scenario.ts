import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1120;

export default {
	'drive-shove': {
		about:
			'A sedan floored into the parked taxi ahead of it (#1343, Drivable cars): the taxi gives way, shoved on and turned a little, a spark where they met; it is no immovable block',
		// Sedan 292 of city 5; the taxi (565) about 9 m ahead, struck about a second after the throttle.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=886.1:0:517.2:287`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 37,
		// From the pavement side, level with where they meet.
		camera: '876.7:0.7:520.6,11,200,-18'
	}
} satisfies Record<string, Scenario>;
