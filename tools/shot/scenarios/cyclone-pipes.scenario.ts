import { EARTH, type Scenario } from './common.ts';

export const order = 1733;

/** The one pair of exhaust pipes (#4276) from close behind, `at` of the way through the change: 0.75 s, from frame 6. */
const BEHIND = 'pilot,3.2,~0,-10';
const change = (what: string, at: number): Scenario => ({
	about: `The Cyclone's exhaust pipes: ${what} (#4276)`,
	query: `${EARTH}&scout=off&shotdrive=whole`,
	steps: at
		? [
				{ frame: 6, down: ['KeyX'] },
				{ frame: 9, up: ['KeyX'] }
			]
		: [],
	frame: at ? 11 + Math.ceil(at * 45) : 40,
	camera: BEHIND
});
const parked = (camera: string, about: string): Scenario => ({
	about: `The Cyclone's exhaust pipes: ${about} (#4276)`,
	query: `${EARTH}&scout=off`,
	frame: 40,
	camera
});

export default {
	'cyclone-pipes': change('ridden, from close behind', 0),
	'cyclone-pipes-lift': change('leaving the tail', 0.42),
	'cyclone-pipes-half': change('on their way up', 0.5),
	'cyclone-pipes-back': change('on the back, before the engines are', 0.76),
	'cyclone-pipes-on': change('as the engines lock on round them', 0.86),
	'cyclone-pipes-parked': parked('-291.5:0.7:-1.5,2.6,80,-14', 'parked, from behind'),
	'cyclone-pipes-parked-side': parked('-291.5:0.7:-1.5,2.6,45,-10', 'parked, from its quarter')
} satisfies Record<string, Scenario>;
