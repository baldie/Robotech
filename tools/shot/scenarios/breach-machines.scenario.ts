import type { Step } from '../../visual/capture.ts';
import { type Scenario } from './common.ts';

export const order = 213;

/**
 * Into the open breach out of Fighter (#2877): transformed on the way in,
 * turned side-on to the hole, then sidling towards it.
 */
const query = 'intro=0&at=breach&mission=entry';
const SIDLE: Step[] = [
	{ frame: 48, down: ['ArrowLeft'] },
	{ frame: 60, up: ['ArrowLeft'] },
	{ frame: 60, down: ['KeyD'] }
];
const frameMs = 100;
const frame = 146;

export default {
	'breach-guardian': {
		about: 'A Guardian sidling in at the breach (#2877): the autopilot takes it, folding',
		query,
		frameMs,
		steps: [{ frame: 32, press: ['KeyX'] }, ...SIDLE],
		frame
	},
	'breach-battloid': {
		about: 'A Battloid sidling in at the breach (#2877): the autopilot takes it, folding',
		query,
		frameMs,
		steps: [{ frame: 32, down: ['KeyX'] }, { frame: 38, up: ['KeyX'] }, ...SIDLE],
		frame
	}
} satisfies Record<string, Scenario>;
