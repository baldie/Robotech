import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 550;

export default {
	'ruin-medium-inside': {
		about: "A flat's kitchen, its block at the medium damage stage (#1632), from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:medium`,
		frameMs: 100,
		frame: 40
	}
} satisfies Record<string, Scenario>;
