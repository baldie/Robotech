import { EARTH, type Scenario } from './common.ts';

export const order = 1533;

export default {
	'earth-home-window': {
		about: 'In through a suburban home’s own broken window (#3493), from its yard',
		query: `${EARTH}&shotpilot=-32.3:0:19.9:90&shotcam=-29.6:1.6:19.9,6,35,8`,
		steps: [
			{ frame: 14, down: ['KeyW'] },
			{ frame: 21, press: ['Space'] }
		],
		frame: 30,
		frameMs: 48
	}
} satisfies Record<string, Scenario>;
