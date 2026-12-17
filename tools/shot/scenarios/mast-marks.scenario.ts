import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 624;

export default {
	'mast-marks': {
		about:
			"Rounds up city 5's first depot's comms mast (#1748, #1762): the marks on it, the depot standing",
		query: `${SHOT_CITY}&shotmastmarks`,
		frameMs: 100,
		frame: 30,
		camera: '-963.3:24:-98,40,180,-4'
	}
} satisfies Record<string, Scenario>;
