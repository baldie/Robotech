import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 530;

export default {
	'ruin-light-inside': {
		about: "A flat's kitchen, its block at the light damage stage (#1632), from the pilot's eyes",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:light`,
		frameMs: 100,
		frame: 40
	}
} satisfies Record<string, Scenario>;
