import { EARTH, type Scenario } from './common.ts';

export const order = 1614;

export default {
	'earth-scores': {
		about:
			"Earth's ending scores screen (#3411): credits skipped, showing this run's score, name entry, Earth's board status, and Return to title",
		query: `${EARTH}&at=chase&wave=won&shotkills=13&scores=off`,
		frameMs: 50,
		steps: [
			{ frame: 60, click: '#victory button[data-choice="finish"]' },
			{ frame: 75, press: ['Space'] }
		],
		frame: 90,
		hud: true
	}
} satisfies Record<string, Scenario>;
