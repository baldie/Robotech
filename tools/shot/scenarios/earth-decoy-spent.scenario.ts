import { EARTH, type Scenario } from './common.ts';

export const order = 1599;

export default {
	'earth-decoy-spent': {
		about:
			'The cell thrown (#2900, #3244), its call over: the band out, the groove dark; `--at 45` is it calling',
		query: `${EARTH}&scout=off&shotpilot=-75.4:0:-18:0`,
		frameMs: 100,
		steps: [
			{ frame: 3, down: ['KeyF'] },
			{ frame: 4, up: ['KeyF'] },
			{ frame: 5, down: ['KeyW'] },
			{ frame: 15, up: ['KeyW'] },
			{ frame: 18, down: ['KeyF'] },
			{ frame: 23, up: ['KeyF'] }
		],
		frame: 145,
		camera: '-75.4:0.08:3.88,0.9,20,-22'
	}
} satisfies Record<string, Scenario>;
