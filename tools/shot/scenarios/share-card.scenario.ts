import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1502;

export default {
	'share-card': {
		about:
			"The picture a shared link shows (#3390, #3479): the fighter banking over Macross City, the pageant's billboard behind it. `public/share.jpg` is this shot, 1272 x 668 from (4, 20), at 1200 x 630",
		query: `${SHOT_CITY}&at=chase&death=off&battle=off`,
		steps: [
			{ frame: 2, down: ['KeyW'] },
			{ frame: 5, down: ['KeyD'] },
			{ frame: 9, up: ['KeyW'] },
			{ frame: 20, up: ['KeyD'], down: ['ArrowLeft'] }
		],
		frame: 31,
		frameMs: 96,
		camera: 'craft,19,109,-20',
		motion: true
	}
} satisfies Record<string, Scenario>;
