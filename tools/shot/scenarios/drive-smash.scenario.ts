import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1110;

export default {
	'drive-smash': {
		about:
			'A classic car floored into a mailbox on the pavement (#1343, Drivable cars): at 25 m/s it knocks it over and drives on through, a little slower; a tree or a lamp post would have stopped it',
		// Classic 260 of city 5, nose up the street; the mailbox at 611.3, 540.2 about 26 m on.
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=586.8:0:534.4:70`,
		frameMs: 48,
		steps: [
			{ frame: 6, press: ['KeyF'] },
			{ frame: 9, down: ['ShiftLeft'] }
		],
		frame: 54,
		// Over the mailbox's spot, back down the street at the car coming through it.
		camera: '611.3:0.5:540.2,12,-110,-22'
	}
} satisfies Record<string, Scenario>;
