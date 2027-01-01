import { EARTH, type Scenario } from './common.ts';

export const order = 1612;

export default {
	'earth-victory': {
		about:
			"Earth's Victory screen after wave 8 (#3411, #4358): Finish or Go for high score (Endless wave), with no Continue to next level",
		query: `${EARTH}&at=chase&wave=won&shotkills=74&scores=off`,
		frameMs: 50,
		frame: 70,
		hud: true
	}
} satisfies Record<string, Scenario>;
