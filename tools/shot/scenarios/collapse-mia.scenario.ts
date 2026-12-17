import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 640;

export default {
	'collapse-mia': {
		about:
			'MIA in a collapsing building (#1518): the pilot in a flat as its block is finished off; it rumbles, falls on them, and the camera watches from the street, then the MIA screen',
		// The kitchen's block brought to its rumble on the first step: it falls 4 s on, the shot
		// holds 4 s on it coming down, then the MIA screen's slow blow, ink and stamp.
		query: `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:rumbling`,
		// 250 ms frames (the most a frame feeds the core): 11 s on, the stamp landed.
		frameMs: 250,
		frame: 44,
		hud: true
	}
} satisfies Record<string, Scenario>;
