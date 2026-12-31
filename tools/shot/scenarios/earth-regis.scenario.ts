import { EARTH, type Scenario } from './common.ts';

export const order = 1731;

/**
 * The Regis in one of the Invid (#3916, Experimental): it stands up the main street with the
 * player in sight, and gestures as she speaks through it, a ring of light over its head.
 * `?shotregis=<kind>:<m>` is which, and how far off.
 */
const held = (
	about: string,
	who: string,
	off: number,
	high: number,
	dist: number,
	frame = 75
): Scenario => ({
	about: `${about}, the Regis speaking through it (#3916)`,
	query: `${EARTH}&saddlegun=off&regis=on&shotregis=${who}:${off}`,
	frame,
	camera: `${-off}:${high}:0,${dist},250,-4`
});

export default {
	'earth-regis-soldier': held('A Soldier 25 m off', 'soldier', 25, 1.4, 5, 45),
	'earth-regis-trooper': held('A Shock Trooper 25 m off', 'trooper', 25, 2.8, 10),
	'earth-regis-enforcer': held('An Enforcer 35 m off', 'enforcer', 35, 5.4, 20),
	'earth-regis-scout': held('A Scout 20 m off', 'scout', 20, 1.5, 6.5),
	'earth-regis-eye': {
		about: 'A Soldier 25 m off with the Regis in it, from the player’s own eye (#3916)',
		query: `${EARTH}&saddlegun=off&regis=on&shotregis=soldier:25`,
		frame: 75
	},
	'earth-regis-first': {
		about:
			'Her first line of a run, on the Invid that hear it, and on the way back (#4164): --frames 6 --every 40 --at 260 is all of it',
		query: `${EARTH}&saddlegun=off&regis=on&shotregis=first:25`,
		frame: 150
	}
} satisfies Record<string, Scenario>;
