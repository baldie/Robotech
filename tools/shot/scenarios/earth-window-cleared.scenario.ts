import { EARTH, type Scenario } from './common.ts';

export const order = 1534;

export default {
	'earth-window-cleared': {
		about:
			'The Earth town: the window shot out and jumped through (#3389), nothing left of its glass, its frame whole',
		query: `${EARTH}&shotpilot=-135.7:0:-6.6:180&shotcam=-135.7:1.6:-9,7,125,8`,
		steps: [
			{ frame: 4, press: ['KeyZ'] },
			{ frame: 14, down: ['KeyW'] },
			{ frame: 28, press: ['Space'] },
			{ frame: 42, up: ['KeyW'] }
		],
		frame: 45,
		frameMs: 48
	}
} satisfies Record<string, Scenario>;
