import { EARTH, type Scenario } from './common.ts';

export const order = 1610;

/** The Invid behind you as a run opens (#2909), as core has it: 2.5 s in, from ahead of it. */
const hunter = (about: string, more = ''): Scenario => ({
	about,
	query: `${EARTH}&at=chase${more}`,
	frame: 25,
	frameMs: 100,
	camera: '-373.3:1.3:-1.5,9,230,-6',
	hud: true
});

export default {
	'earth-hunter': hunter(
		'The Invid Scout coming after you as a played run opens, its ! up (#2909)'
	),
	'earth-hunter-unmarked': hunter('The same Invid Scout with no ? or ! (#2909)', '&scoutmarks=off'),
	'earth-chase': {
		about:
			'A played run of the Earth town as it opens (#2906): riding in from outside the ruins, hunted, the wave counter up',
		query: `${EARTH}&at=chase`,
		steps: [{ frame: 2, down: ['KeyW'] }],
		frame: 60,
		hud: true
	}
} satisfies Record<string, Scenario>;
