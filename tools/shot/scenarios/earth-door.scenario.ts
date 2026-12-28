import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1523;

/** Before house 5's front door, and running straight at it. */
const FRONT = `${EARTH}&scout=off&shotpilot=-123.6:0:-53:270`;
const RUN: Step[] = [{ frame: 6, down: ['KeyW'] }];

export default {
	'earth-door-shut': {
		about: "A house's street door (#3366), shut with the pilot a stride off it",
		query: `${EARTH}&scout=off&shotpilot=-124.4:0:-53:270`,
		frame: 12
	},
	'earth-door-push': {
		about: "Running into a house's street door (#3366): its two leaves swing in off the pilot",
		query: FRONT,
		steps: RUN,
		frame: 48,
		camera: 'pilot,4,~150,-14'
	},
	'earth-door-open': {
		about: "Through a house's street door (#3366), its leaves folded back behind the pilot",
		query: FRONT,
		steps: RUN,
		frame: 56,
		camera: '-124:2.2:-53,4.5,200,-6'
	},
	'earth-door-out': {
		about: 'Out of a house by its street door (#3366): the same leaves swing out over the step',
		query: `${EARTH}&scout=off&shotpilot=-129.4:0.3:-53:90`,
		steps: RUN,
		frame: 40,
		camera: 'pilot,4.5,~210,-12'
	}
} satisfies Record<string, Scenario>;
