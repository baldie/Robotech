import { EARTH, type Scenario } from './common.ts';

export const order = 1906;

/** Eight waves on Earth (#4358): what of it is on the screen, with no Invid about. */
export default {
	'earth-eight-pips': {
		about: 'The lull after wave 1 on Earth: a pip for each of its eight waves (#4358)',
		query: `${EARTH}&at=chase&wave=lull`,
		frame: 40,
		hud: true
	},
	'earth-eight-pips-phone': {
		about: '...on a phone (#4358)',
		query: `${EARTH}&at=chase&wave=lull`,
		frame: 40,
		hud: true,
		device: 'phone'
	},
	'earth-eight-speed': {
		about:
			"An eight-wave speedrun's scores screen (#3750, #4358), its time staged (`?shotspeed=`), the board off",
		query: `${EARTH}&at=chase&wave=won&shotspeed=1650500&scores=off`,
		frameMs: 50,
		steps: [
			{ frame: 60, click: '#victory button[data-choice="finish"]' },
			{ frame: 75, press: ['Space'] }
		],
		frame: 90,
		hud: true
	},
	'menu-hiscores-three': {
		about:
			"The menu's High scores on the three-wave runs' tab (#4358), from a local relay (`npm run mp:server`)",
		query: `${EARTH}&at=chase&wave=lull&scores=http://localhost:4188/scores`,
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#hiscores-show' },
			{ frame: 18, click: '#hiscores-tabs [data-board="speed"]' }
		],
		frame: 34,
		hud: true
	}
} satisfies Record<string, Scenario>;
