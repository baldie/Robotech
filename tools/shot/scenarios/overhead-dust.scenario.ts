import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 731;

/**
 * Dust from an underground ceiling (#2460): the wave's own pods walk the
 * boulevard on the tick, the pilot stands under it. No foe is in view.
 */
const WALK = `${SHOT_CITY}&at=chase&shotfoes=6&death=off`;

export default {
	'overhead-tunnel': {
		about:
			'Dust shaken from the road tunnel’s ceiling by a foe walking the boulevard overhead (#2460), the pilot’s eyes',
		query: `${WALK}&shotpilot=-752:-17.75:-57:90`,
		frameMs: 96,
		frame: 46,
		camera: 'pilot,0,~0,24'
	},
	'overhead-bunker': {
		about:
			'Dust shaken from a depot bunker’s ceiling by a foe on the street past it (#2460), the pilot’s eyes',
		query: `${WALK}&shotpilot=-966.5:-4.5:-107:0`,
		frameMs: 96,
		frame: 36,
		camera: 'pilot,0,~15,14'
	}
} satisfies Record<string, Scenario>;
