import { EARTH, type Scenario } from './common.ts';

export const order = 1590;

/** The rider works the Cyclone (#4085), from its own chase seat unless a camera says so. */
const ride = (
	about: string,
	steps: NonNullable<Scenario['steps']>,
	frame: number,
	camera: string | null = null,
	at = '&at=edge'
): Scenario => ({
	about,
	query: `${EARTH}${at}&scout=off&shotdrive=whole`,
	steps,
	frame,
	...(camera ? { camera } : { hud: true })
});
const go = { frame: 5, down: ['ShiftLeft'] };
const right = [go, { frame: 75, down: ['KeyD'] }];
const left = [go, { frame: 75, down: ['KeyA'] }];

export default {
	'cyclone-rider-knee': ride(
		'Flat out into a hard right: the knee on the road (#4085)',
		right,
		125
	),
	'cyclone-rider-knee-left': ride('The same to the left (#4085)', left, 98),
	'cyclone-rider-knee-side': ride(
		'The knee on the road, from ahead and low (#4085)',
		right,
		98,
		'pilot,4,~-110,-14'
	),
	'cyclone-rider-tuck': ride('Flat out: down behind the screen (#4085)', [go], 190),
	'cyclone-rider-brake': ride(
		'Braking: sat up (#4085)',
		[go, { frame: 120, up: ['ShiftLeft'], down: ['KeyS'] }],
		140
	),
	'cyclone-rider-slide': ride(
		'A brake slide, the inside boot skimming the road (#4085)',
		[go, { frame: 50, up: ['ShiftLeft'], down: ['KeyS', 'KeyD'] }],
		63,
		null,
		''
	),
	'cyclone-rider-stop': ride(
		'Stopped: a foot down and the bike tilted onto it (#4085)',
		[go, { frame: 40, up: ['ShiftLeft'], down: ['KeyS'] }, { frame: 62, up: ['KeyS'] }],
		120,
		null,
		''
	),
	'cyclone-rider-air': ride(
		'Off a heap of rubble: up on the pegs (#4085)',
		[go, { frame: 80, down: ['KeyD'] }, { frame: 122, up: ['KeyD'] }],
		236
	),
	'cyclone-rider-land': ride(
		'Down from it: the bike on its springs, the rider folded over it (#4085)',
		[go, { frame: 80, down: ['KeyD'] }, { frame: 122, up: ['KeyD'] }],
		317,
		'pilot,5,~90,-6'
	)
} satisfies Record<string, Scenario>;
