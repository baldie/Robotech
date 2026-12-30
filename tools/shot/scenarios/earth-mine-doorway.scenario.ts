import { EARTH, type Scenario } from './common.ts';

export const order = 1596.2;

export default {
	'earth-mine-doorway': {
		about: 'A mine (#3823) planted in a house’s street doorway and armed, its light on',
		query: `${EARTH}&scout=off&shotmines=on&shotpilot=-184.2:0:1.9:142`,
		frameMs: 50,
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 6, up: ['KeyF'] },
			{ frame: 8, down: ['KeyW', 'ShiftLeft'] },
			{ frame: 49, up: ['KeyW', 'ShiftLeft'] },
			{ frame: 53, down: ['KeyF'] },
			{ frame: 62, up: ['KeyF'] },
			{ frame: 65, down: ['KeyS'] }
		],
		frame: 88,
		camera: '-175:0.6:-9.6,5,200,-18'
	}
} satisfies Record<string, Scenario>;
