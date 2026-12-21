import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 446;

/**
 * Battloid carries a car as a shield and hurls it (#2356, Options >
 * Experimental > Battloid grapple, carry and throw): a Battloid stood 9 m
 * across the nearest parked car (`?shotcarside=9`) presses Use (F) and lifts
 * it to chest height; then Fire (Q) hurls it down the street.
 */
const STREET = `${SHOT_CITY}&at=backtohull&death=off&grapple=on&shotcarside=9`;
const LIFT = [{ frame: 10, press: ['KeyF'] }];
const HURL = [...LIFT, { frame: 70, down: ['KeyQ'] }, { frame: 74, up: ['KeyQ'] }];
const SIDE = 'craft,45,~70,8';
/** From behind and above, down the throw. */
const OVER = 'craft,35,~25,-25';

export default {
	'battloid-car-lift': {
		about:
			'Battloid lifts the car in front (#2356): held at chest height, crosswise, from its left',
		query: STREET,
		steps: LIFT,
		frame: 60,
		camera: SIDE
	},
	'battloid-car-hurl': {
		about: 'Battloid hurls the car (#2356): mid-flight, half a second after Fire',
		query: STREET,
		steps: HURL,
		frame: 100,
		camera: OVER
	},
	'battloid-car-landed': {
		about: 'The hurled car down as a wreck (#2356), burning, its fuse lit',
		query: STREET,
		steps: HURL,
		frame: 150,
		camera: OVER
	}
} satisfies Record<string, Scenario>;
