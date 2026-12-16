import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 590;

export default {
	'ruin-lastleg-inside': {
		about:
			"A flat's living room, its block at the lastleg damage stage (#1632): heavy smoke and dust under the ceiling, fire on the floor (#1709), from the pilot's eyes, looking up a little",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:living&shotruin=near:lastleg`,
		frameMs: 100,
		frame: 40,
		camera: 'pilot,0,~35,4'
	}
} satisfies Record<string, Scenario>;
