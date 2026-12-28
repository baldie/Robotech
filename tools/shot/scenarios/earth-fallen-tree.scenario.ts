import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1730;

/** Straight at it, for a second. */
const RUN: Step[] = [{ frame: 6, down: ['KeyW'] }];

export default {
	'earth-fallen-tree': {
		about:
			'Running at the trunk of the tree fallen on a cape cod house (#3495): stopped at the bark',
		query: `${EARTH}&scout=off&shotpilot=-77:0:-54.5:90`,
		steps: RUN,
		frame: 70,
		camera: '-74.5:1.2:-54.5,8,145,-10'
	}
} satisfies Record<string, Scenario>;
