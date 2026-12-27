import { EARTH, type Scenario } from './common.ts';

export const order = 1534;

export default {
	'earth-window-cleared': {
		about:
			'The Earth town: the window shot out and jumped through (#3389), nothing left of its glass, its frame whole',
		query: `${EARTH}&shotpilot=51:0:6.6:0&shotcam=51:1.6:9,7,-55,8`,
		steps: [
			{ frame: 4, press: ['KeyZ'] },
			{ frame: 14, down: ['KeyW'] },
			{ frame: 21, press: ['Space'] },
			{ frame: 34, up: ['KeyW'] }
		],
		frame: 42,
		frameMs: 48
	}
} satisfies Record<string, Scenario>;
