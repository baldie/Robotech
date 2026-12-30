import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1596.1;

const PICKED: Step[] = [
	{ frame: 4, down: ['KeyF'] },
	{ frame: 6, up: ['KeyF'] }
];
const hand = (about: string, steps: Step[]): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotmines=on&shotpilot=-184.2:0:1.9:90`,
	frameMs: 50,
	steps: [...PICKED, ...steps],
	frame: 24,
	camera: 'pilot,1.3,~-115,-6,0.75'
});

export default {
	'earth-mine-hand': hand('A mine (#3823) hung by its loop from the fist, the pilot standing', []),
	'earth-mine-walk': hand('A mine (#3823) in the hand of a pilot on the move', [
		{ frame: 10, down: ['KeyW'] }
	]),
	'earth-mine-run': hand('A mine (#3823) in the hand of a pilot at a sprint', [
		{ frame: 10, down: ['KeyW', 'ShiftLeft'] }
	])
} satisfies Record<string, Scenario>;
