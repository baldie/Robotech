import { EARTH, type Scenario } from './common.ts';

export const order = 1596.2;

export default {
	'earth-mine-doorway': {
		about: 'A mine (#3823) planted in a house’s street doorway and armed, its light on',
		query: `${EARTH}&scout=off&shotmines=on&shotpilot=-184.2:0:1.9:152`,
		frameMs: 50,
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 6, up: ['KeyF'] },
			{ frame: 8, down: ['KeyW', 'ShiftLeft'] },
			{ frame: 47, up: ['KeyW', 'ShiftLeft'] },
			{ frame: 52, down: ['KeyF'] },
			{ frame: 61, up: ['KeyF'] },
			{ frame: 64, down: ['KeyS'] }
		],
		frame: 90,
		camera: '-175:0.6:-9.6,3.2,150,-20'
	}
} satisfies Record<string, Scenario>;
