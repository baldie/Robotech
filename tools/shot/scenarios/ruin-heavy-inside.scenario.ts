import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 570;

export default {
	'ruin-heavy-inside': {
		about:
			"A flat's living room, its block at the heavy damage stage (#1632): heavy smoke and dust under the ceiling (#1709), from the pilot's eyes, looking up a little",
		query: `${SHOT_CITY}&at=chase&shotpilot=room:living&shotruin=near:heavy`,
		frameMs: 100,
		frame: 40,
		camera: 'pilot,0,~0,10'
	}
} satisfies Record<string, Scenario>;
