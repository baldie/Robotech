import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1596;

const QUERY = `${EARTH}&scout=off&shotmines=on&shotpilot=-292.8:0:1.9:90`;
/** One of the two at the start picked up, carried off from the other and set down. */
const SET: Step[] = [
	{ frame: 4, down: ['KeyF'] },
	{ frame: 6, up: ['KeyF'] },
	{ frame: 8, down: ['KeyA'] },
	{ frame: 25, up: ['KeyA'] },
	{ frame: 30, down: ['KeyF'] },
	{ frame: 40, up: ['KeyF'] }
];
const close = (about: string, frame: number): Scenario => ({
	about: `${about} (#4482)`,
	query: QUERY,
	frameMs: 50,
	steps: SET,
	frame,
	camera: 'pilot,2,~150,-38,0'
});

export default {
	'earth-mine-armed': {
		about: 'A mine (#2901) planted in the street and armed, its light on, the pilot backing off',
		query: QUERY,
		frameMs: 50,
		steps: [...SET, { frame: 54, down: ['KeyS'] }],
		frame: 66,
		hud: true
	},
	'earth-mine-dark': close('A mine just set down, close: its display dark', 50),
	'earth-mine-lit': close('...and armed: its display lit', 62)
} satisfies Record<string, Scenario>;
