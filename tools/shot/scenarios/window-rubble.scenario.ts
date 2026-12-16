import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 40;

export default {
	'window-rubble': {
		about:
			"Window dolls (#1619): the first window doll's building (539 in city 5) brought down; its doll thrown onto the pile (a loot beam there), no glint left over the rubble",
		query: `${SHOT_CITY}&windowdolls=on&at=windowdollfar&shotruin=539:rubble`,
		// 250 ms frames (the most a frame feeds the core): 25 s on, the dust cleared off the pile.
		frameMs: 250,
		frame: 100,
		camera: 'building:539,40,~0,-35'
	}
} satisfies Record<string, Scenario>;
