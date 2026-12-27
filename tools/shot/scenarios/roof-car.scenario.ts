import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1145;

/**
 * The parking garage's roof car (#1857): city 5's garage stands at
 * (-233.5, 564.2), turned half round, its roof deck's top at 6.85 m; the car
 * in its bay at (-236.97, 566.99), nose in toward -x.
 */
const PARKED = `${SHOT_CITY}&at=chase&death=off&shotpilot=-232:6.85:567:270`;
// At its driver's door (its left, -z of it), facing its way.
const AT_DOOR = `${SHOT_CITY}&at=chase&death=off&shotpilot=-236.4:6.85:565.2:270`;

/** Into it, backed out of its bay, round onto the ramp's head and down to deck 2. */
const DOWN = [
	{ frame: 6, press: ['KeyF'] },
	{ frame: 10, down: ['KeyS'] },
	{ frame: 22, down: ['KeyD'] },
	{ frame: 44, up: ['KeyD'] },
	{ frame: 58, down: ['KeyD'] },
	{ frame: 74, up: ['KeyS', 'KeyD'] },
	{ frame: 80, down: ['ShiftLeft', 'KeyD'] },
	{ frame: 96, up: ['KeyD'] },
	{ frame: 104, up: ['ShiftLeft'] },
	{ frame: 104, down: ['KeyD'] },
	{ frame: 126, up: ['KeyD'] },
	{ frame: 126, down: ['ShiftLeft'] }
];

export default {
	'roof-car': {
		about:
			"The parking garage's roof car (#1857): one car parked square in a bay on the roof deck, nose in, 25% faster than its model",
		query: PARKED,
		frameMs: 48,
		frame: 24,
		camera: '-236.97:6.85:566.99,14,40,-38'
	},
	'roof-car-phone': {
		about: "The parking garage's roof car (#1857) parked in its roof bay, on a phone",
		query: PARKED,
		frameMs: 48,
		frame: 24,
		camera: '-236.97:6.85:566.99,14,40,-38',
		device: 'phone'
	},
	'roof-car-ramp': {
		about:
			"The parking garage's roof car (#1857) driven out of its bay and down the ramp to deck 2. Add --frames for the drive",
		query: AT_DOOR,
		frameMs: 48,
		steps: DOWN,
		frame: 138,
		camera: '-225.3:5.5:566,18,140,-35'
	},
	'roof-car-ramp-phone': {
		about: "The parking garage's roof car (#1857) driven down the ramp, on a phone",
		query: AT_DOOR,
		frameMs: 48,
		steps: DOWN,
		frame: 138,
		camera: '-225.3:5.5:566,18,140,-35',
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
