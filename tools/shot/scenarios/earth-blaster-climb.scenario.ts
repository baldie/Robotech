import { EARTH, type Scenario } from './common.ts';

export const order = 1532;

export default {
	'earth-blaster-climb': {
		about: 'In through the window the hand blaster shot out (#2896), from the street',
		query: `${EARTH}&shotpilot=51:0:6.6:0&shotcam=51:1.6:9,7,-55,8`,
		steps: [
			{ frame: 4, press: ['KeyZ'] },
			{ frame: 14, down: ['KeyW'] },
			{ frame: 21, press: ['Space'] }
		],
		frame: 27,
		frameMs: 48
	}
} satisfies Record<string, Scenario>;
