import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1732;

/** Straight at it, for a second. */
const RUN: Step[] = [{ frame: 6, down: ['KeyW'] }];

export default {
	'earth-leant-tin': {
		about:
			'Running at the sheet of roof tin leant on the wrecked farmhouse (#4217): stopped at the tin',
		query: `${EARTH}&scout=off&shotpilot=180.2:0:-33.5:0`,
		steps: RUN,
		frame: 70,
		camera: '180.2:1.4:-30,7,60,-10'
	}
} satisfies Record<string, Scenario>;
