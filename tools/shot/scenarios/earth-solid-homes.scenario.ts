import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1524;

/** Straight at it, for a second. */
const RUN: Step[] = [{ frame: 6, down: ['KeyW'] }];

export default {
	'earth-chimney': {
		about: 'Running along a home’s wall into its brick chimney (#3494): stopped at the brick',
		query: `${EARTH}&scout=off&shotpilot=71.7:0:-27.2:0`,
		steps: RUN,
		frame: 70,
		camera: '71.7:1.6:-23.6,8,280,-8'
	},
	'earth-porch-rail': {
		about: 'Running at a farmhouse’s porch rail from its yard (#3494): stopped at the rail',
		query: `${EARTH}&scout=off&shotpilot=25.2:0:-73.8:0`,
		steps: RUN,
		frame: 70,
		camera: '25.2:1.4:-71.2,6,40,-10'
	}
} satisfies Record<string, Scenario>;
