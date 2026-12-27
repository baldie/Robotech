import { EARTH, type Scenario } from './common.ts';

export const order = 1583;

export default {
	'earth-ride-side': {
		about: "The Cyclone's rider (#2894) from the side, leaning into a right turn",
		query: `${EARTH}&at=edge&shotdrive=whole`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 73, down: ['KeyD'] }
		],
		frame: 92,
		camera: 'pilot,4.5,~120,-8'
	}
} satisfies Record<string, Scenario>;
