import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 501;

export default {
	'craft-fade': {
		about:
			"A fighter against a wall in a run that flew into the city (#3088): the wall pushes the game's own eye into it, and it dissolves so you see past it",
		query: `${SHOT_CITY}&at=chase&death=off`,
		steps: [
			{ frame: 2, down: ['KeyW', 'ArrowRight'] },
			{ frame: 20, up: ['KeyW'] }
		],
		frameMs: 48,
		frame: 160
	}
} satisfies Record<string, Scenario>;
