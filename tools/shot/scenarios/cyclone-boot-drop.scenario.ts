import { EARTH, type Scenario } from './common.ts';

export const order = 1588;

/**
 * Boot drop (#3585, standard on Earth since #3731): transform on the Cyclone, sprint toward the
 * six Scouts bunched down the street, hold jump from frame 150 to 182 (all its
 * burn, #3596), and land hard on the lead middle Scout at about frame 277, crushing it
 * and throwing its neighbours back.
 */
const drop = (
	about: string,
	frame: number,
	camera: string | null = 'pilot,12,~25,-32',
	more = ''
): Scenario => ({
	about,
	query: `${EARTH}&saddlegun=off&shotbunch=6${more}`,
	steps: [
		{ frame: 2, down: ['KeyX'] },
		{ frame: 4, up: ['KeyX'] },
		{ frame: 60, down: ['KeyW', 'ShiftLeft'] },
		{ frame: 150, down: ['Space'] },
		{ frame: 155, up: ['ShiftLeft'] },
		{ frame: 165, up: ['KeyW'] },
		{ frame: 182, up: ['Space'] }
	].filter((s) => s.frame < frame),
	frame,
	...(camera ? { camera } : { hud: true })
});

export default {
	'cyclone-boot-drop-fall': drop(
		'Coming down boots first over the Invid Scouts (#3585)',
		264,
		'pilot,12,~25,-32'
	),
	'cyclone-boot-drop-land': drop(
		'Right after landing: one Scout crushed, its neighbours thrown back (#3585)',
		281,
		'pilot,12,~25,-32'
	),
	'cyclone-boot-drop-off': drop(
		'The same drop with Boot drop off: all six Scouts stay on their feet (#3585)',
		281,
		'pilot,12,~25,-32',
		'&bootdrop=off'
	)
} satisfies Record<string, Scenario>;
