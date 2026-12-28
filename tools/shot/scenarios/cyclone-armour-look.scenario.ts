import { EARTH, type Scenario } from './common.ts';

export const order = 1589;

export default {
	'cyclone-armour-doorway': {
		about:
			'The Cyclone in armour with its back to a house’s street door (#3395): the eye stays out in the street, as on foot',
		query: `${EARTH}&scout=off&shotdrive=whole`,
		frameMs: 48,
		steps: [
			{ frame: 4, down: ['KeyX'] },
			{ frame: 6, up: ['KeyX'] },
			{ frame: 24, down: ['ArrowLeft'] },
			{ frame: 27, up: ['ArrowLeft'] },
			{ frame: 28, down: ['KeyW'] },
			{ frame: 81, up: ['KeyW'] },
			{ frame: 87, down: ['ArrowRight'] },
			{ frame: 101, up: ['ArrowRight'] }
		],
		frame: 109,
		hud: true
	},
	'cyclone-saddle-radar': {
		about:
			'In the saddle after getting on with the radar held enlarged, the button since let go (#3395): small again',
		query: `${EARTH}&scout=off`,
		frameMs: 48,
		steps: [
			{ frame: 3, down: ['KeyW'] },
			{ frame: 14, up: ['KeyW'] },
			{ frame: 18, down: ['KeyQ'] },
			{ frame: 28, down: ['KeyF'] },
			{ frame: 30, up: ['KeyF'] },
			{ frame: 34, up: ['KeyQ'] }
		],
		frame: 52,
		hud: true
	}
} satisfies Record<string, Scenario>;
