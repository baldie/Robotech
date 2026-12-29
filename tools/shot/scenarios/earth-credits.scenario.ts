import { EARTH, type Scenario } from './common.ts';

export const order = 1613;

export default {
	'earth-credits': {
		about:
			"Earth's ending credits roll (#3411): Finish clicked on Victory, rolling credits parsed from /credits.txt with the fan-project notice",
		query: `${EARTH}&at=chase&wave=won&shotkills=13&scores=off`,
		frameMs: 50,
		steps: [{ frame: 60, click: '#victory button[data-choice="finish"]' }],
		frame: 120,
		hud: true
	}
} satisfies Record<string, Scenario>;
