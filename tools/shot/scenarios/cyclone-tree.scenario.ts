import { EARTH, type Scenario } from './common.ts';

export const order = 1591;

export default {
	'cyclone-tree': {
		about: 'The Cyclone in armour with its gun held on a birch: it goes over, burning (#3988)',
		query: `${EARTH}&scout=off&shotdrive=whole`,
		frameMs: 48,
		steps: [
			{ frame: 4, down: ['KeyX'] },
			{ frame: 6, up: ['KeyX'] },
			{ frame: 24, down: ['ArrowLeft'] },
			{ frame: 36, up: ['ArrowLeft'] },
			{ frame: 37, mouse: { x: 0.5, y: 0.5 } },
			{ frame: 38, mouse: { x: 0.5, y: 0.41 } },
			{ frame: 40, down: ['KeyQ'] }
		],
		frame: 86
	}
} satisfies Record<string, Scenario>;
