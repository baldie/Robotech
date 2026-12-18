import { type Scenario } from './common.ts';

export const order = 132;

export default {
	'menu-hiscores': {
		about:
			"The menu's High scores open (#1589): the top 10 from a local relay (`npm run mp:server`); with none running it says the board can't be reached",
		query: 'intro=0&scores=http://localhost:4188/scores',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#hiscores-show' }
		],
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
