import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 4386;

/**
 * The Veritech's gun (#4386, SianavaIV's GU-11) from close by: its lettering on either side in a
 * parked Battloid's hand (a craft nobody is in does not fade before the eye), kneeling, its
 * fire in Fighter and Guardian, and on its way from the one to the other. `--query newveritech=off` is the old Veritech and its gun.
 */
const PARKED = `${SHOT_CITY}&at=backtohull&death=off`;
const STREET = `${SHOT_CITY}&at=guardianstreet&death=off`;
const FLYING = `${SHOT_CITY}&at=chase&death=off`;
const OUT: Step[] = [
	{ frame: 2, down: ['KeyF'] },
	{ frame: 3, up: ['KeyF'] }
];

/** A Battloid stood up out of Guardian, holding the trigger for over a second (#4479). */
const firing = (about: string, camera: string): Scenario => ({
	about,
	query: STREET,
	frameMs: 100,
	steps: [
		{ frame: 2, down: ['KeyX'] },
		{ frame: 8, up: ['KeyX'] },
		{ frame: 24, mouse: { x: 0.5, y: 0.45 } },
		{ frame: 26, down: ['KeyQ'] }
	],
	frame: 38,
	viewport: { width: 1920, height: 1080 },
	camera
});

const side = (about: string, camera: string): Scenario => ({
	about,
	query: PARKED,
	frameMs: 200,
	steps: OUT,
	frame: 12,
	camera
});

export default {
	'gun-right': side(
		"The GU-11's right side in the Battloid's hand (#4386)",
		'craft,10,~-125,0,2.5'
	),
	'gun-left': side("The GU-11's left side in the Battloid's hand (#4386)", 'craft,10,~120,0,2.5'),
	'gun-kneel': {
		about: 'The GU-11 in hand, the Battloid down on one knee (#4386)',
		query: STREET,
		frameMs: 100,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 8, up: ['KeyX'] },
			{ frame: 24, down: ['KeyC'] }
		],
		frame: 36,
		camera: 'craft,19,~-100,-3'
	},
	'gun-guardian': {
		about: 'A Guardian firing the GU-11 on the move (#4386), from its right and below',
		query: STREET,
		frameMs: 50,
		steps: [
			{ frame: 4, down: ['KeyW'] },
			{ frame: 24, down: ['KeyQ'] }
		],
		frame: 32,
		camera: 'craft,20,~-120,-4'
	},
	'gun-fighter': {
		about: 'A Fighter firing the GU-11 from under its body (#4386), from below and ahead',
		query: FLYING,
		frameMs: 50,
		steps: [{ frame: 4, down: ['KeyQ'] }],
		frame: 12,
		camera: 'craft,20,~-120,20'
	},
	'gun-fire-left': firing(
		'A Battloid in sustained fire (#4479): from its left, the barrels out past the forearm',
		'craft,21,~92,3,0.5'
	),
	'gun-fire-right': firing(
		'The same from its right and ahead: the flash at the barrels, the brass off its side',
		'craft,21,~-130,0,0.5'
	),
	'gun-fire-front': firing('The same from ahead', 'craft,21,~-160,-6,0.5'),
	'gun-fire-under': firing('The same from below', 'craft,21,~-140,10,0.5'),
	'gun-transform': {
		about: 'The GU-11 off the wing and into the fist, Fighter to Guardian (#4386), from its right',
		query: FLYING,
		frameMs: 50,
		steps: [
			{ frame: 4, down: ['KeyX'] },
			{ frame: 5, up: ['KeyX'] }
		],
		frame: 23,
		camera: 'craft,21,~-120,3'
	}
} satisfies Record<string, Scenario>;
