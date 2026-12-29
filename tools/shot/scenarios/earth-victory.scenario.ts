import { EARTH, type Scenario } from './common.ts';

export const order = 1612;

export default {
	'earth-victory': {
		about:
			"Earth's Victory screen after wave 3 (#3411): Finish or Go for high score (Endless wave), with no Continue to next level",
		query: `${EARTH}&at=chase&wave=won&shotkills=13&scores=off`,
		frameMs: 50,
		frame: 70,
		hud: true
	}
} satisfies Record<string, Scenario>;
