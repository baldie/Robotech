import { EARTH, type Scenario } from './common.ts';

export const order = 1589;

export default {
	'cyclone-trample': {
		about:
			'The Cyclone in armour walking sideways through a front yard’s fence, two panels going over (#3821)',
		query: `${EARTH}&scout=off&shotdrive=whole`,
		frameMs: 48,
		steps: [
			{ frame: 2, down: ['ShiftLeft'] },
			{ frame: 52, up: ['ShiftLeft'], down: ['KeyX'] },
			{ frame: 54, up: ['KeyX'] },
			{ frame: 105, down: ['KeyD'] }
		],
		frame: 140,
		camera: 'pilot,7,~150,-14'
	},
	'cyclone-trample-ride': {
		about: 'The Cyclone at speed through a row of front yard fence, panels down behind it (#3821)',
		query: `${EARTH}&scout=off&shotdrive=whole`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 119, down: ['KeyD'] },
			{ frame: 143, up: ['KeyD'] },
			{ frame: 152, down: ['KeyA'] },
			{ frame: 176, up: ['KeyA'] }
		],
		frame: 236,
		camera: '-76:0.5:-10.3,15,130,-22'
	}
} satisfies Record<string, Scenario>;
