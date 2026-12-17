import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 626;

export default {
	'mast-marks-fallen': {
		about:
			'The same depot brought down (#1748, #1762): its mast gone, and the marks on it with it, none left in the air',
		query: `${SHOT_CITY}&shotmastmarks&shotruin=49:rubble`,
		// 250 ms frames: 9 s on, settled, well inside the marks' 30 s life.
		frameMs: 250,
		frame: 36,
		camera: '-963.3:24:-98,40,180,-4'
	}
} satisfies Record<string, Scenario>;
