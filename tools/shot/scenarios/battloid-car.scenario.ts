import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 446;

/**
 * Battloid carries a car overhead and pitches it (#2356, #2843, standard
 * since #2476): a Battloid stood 9 m across the nearest parked car
 * (`?shotcarside=9`) presses Use (F) and lifts it over its head on its left
 * hand; then Fire (Q) pitches it down the street: the windup, the release 36
 * frames after the pull, the follow-through and the push back. For the view
 * from behind add `--camera craft,45,~0,8`.
 */
const STREET = `${SHOT_CITY}&at=backtohull&death=off&shotcarside=9`;
const LIFT = [{ frame: 10, press: ['KeyF'] }];
const HURL = [...LIFT, { frame: 70, down: ['KeyQ'] }, { frame: 74, up: ['KeyQ'] }];
const SIDE = 'craft,45,~90,6';
/** Over its shoulder from right behind: the spiral end on (#2886). */
const BEHIND = 'craft,13,~0,-4,4';
/** From behind and above, down the throw. */
const OVER = 'craft,35,~25,-25';

export default {
	'battloid-car-lift': {
		about:
			'Battloid lifts the car in front (#2843): held over its head on the left hand, from its left',
		query: STREET,
		steps: LIFT,
		frame: 60,
		camera: SIDE
	},
	'battloid-car-windup': {
		about: 'Battloid winds up to pitch the car (#2843): the arm and the torso drawn right back',
		query: STREET,
		steps: HURL,
		frame: 94,
		camera: SIDE
	},
	'battloid-car-release': {
		about:
			'Battloid lets the car go (#2843): the arm swung forward over the shoulder, the car just off the hand',
		query: STREET,
		steps: HURL,
		frame: 107,
		camera: SIDE
	},
	'battloid-car-follow': {
		about:
			'Battloid follows through (#2843): the arm down across the body, the push back nearly over',
		query: STREET,
		steps: HURL,
		frame: 120,
		camera: SIDE
	},
	'battloid-car-spiral': {
		about: 'The car spiralling away like a football (#2886), from behind the Battloid',
		query: STREET,
		steps: HURL,
		frame: 116,
		camera: BEHIND
	},
	'battloid-car-hurl': {
		about: 'Battloid hurls the car (#2356): mid-flight, half a second after it left the hand',
		query: STREET,
		steps: HURL,
		frame: 136,
		camera: OVER
	},
	'battloid-car-landed': {
		about: 'The hurled car down as a wreck (#2356), burning, its fuse lit',
		query: STREET,
		steps: HURL,
		frame: 186,
		camera: OVER
	}
} satisfies Record<string, Scenario>;
