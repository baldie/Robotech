import { EARTH, type Scenario } from './common.ts';

export const order = 1731;

/** What an Enforcer's beam leaves in the ground (#4290): the pilot steps out from in front as it winds up, the beam comes and goes, and the eye is on the ground alone. */
const scorch = (
	about: string,
	stage: string,
	camera: string,
	more: Partial<Scenario> = {}
): Scenario => ({
	about,
	query: `${EARTH}&saddlegun=off&shotenforcer=${stage}`,
	frameMs: 50,
	steps: [
		{ frame: 18, down: ['KeyD', 'ShiftLeft'] },
		{ frame: 60, up: ['KeyD', 'ShiftLeft'] }
	],
	frame: 112,
	camera,
	...more
});

export default {
	'earth-beam-scorch': scorch(
		'The ground an Enforcer burnt, its beam gone (#4290)',
		'45',
		'7.2:0.5:0,20,60,-30'
	),
	'earth-beam-scorch-far': scorch(
		'...from up the street, black and cold (#4290)',
		'45',
		'7.2:0.5:0,32,90,-9',
		{ frame: 175 }
	),
	'earth-beam-scorch-dune': scorch(
		'...on the side of a dune, lying along it (#4290)',
		'45,dune',
		'-880.3:0.8:193,16,60,-20'
	)
} satisfies Record<string, Scenario>;
