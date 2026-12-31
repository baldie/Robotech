import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 4282;

/**
 * The New Veritech (#4282, `?newveritech=on`) changing over part by part, both
 * ways and turned back midway, the eye riding close by it: `--frames 7 --every 4`
 * is the strip. `--query newveritech=off` is today's Veritech at the same moment.
 */
const ON = 'death=off&newveritech=on';
const STREET = `${SHOT_CITY}&at=guardianstreet&${ON}`;
const FLYING = `${SHOT_CITY}&at=chase&${ON}`;
const FRONT = 'craft,24,~150,-6';

const hold = (frame: number): Step[] => [
	{ frame, down: ['KeyX'] },
	{ frame: frame + 10, up: ['KeyX'] }
];

const shot = (about: string, query: string, steps: Step[], frame: number): Scenario => ({
	about,
	query,
	steps,
	frame,
	frameMs: 50,
	camera: FRONT
});

export default {
	'new-veritech-stand': shot(
		'New Veritech (#4282): Guardian to Battloid, the body changing over last',
		STREET,
		hold(2),
		36
	),
	'new-veritech-kneel': shot(
		'New Veritech (#4282): Battloid back to Guardian',
		STREET,
		[...hold(2), { frame: 70, press: ['KeyX'] }],
		104
	),
	'new-veritech-reverse': shot(
		'New Veritech (#4282): Guardian to Battloid, turned back midway',
		STREET,
		[...hold(2), { frame: 17, press: ['KeyX'] }],
		44
	),
	'new-veritech-drop': shot(
		'New Veritech (#4282): Fighter to Guardian, the legs changing first, then the arms',
		FLYING,
		[{ frame: 4, press: ['KeyX'] }],
		36
	),
	'new-veritech-climb': shot(
		'New Veritech (#4282): Guardian back to Fighter',
		FLYING,
		[
			{ frame: 4, press: ['KeyX'] },
			{ frame: 60, press: ['KeyX'] }
		],
		92
	)
} satisfies Record<string, Scenario>;
