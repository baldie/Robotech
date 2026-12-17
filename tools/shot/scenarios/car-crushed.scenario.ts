import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1080;

export default {
	'car-crushed': {
		about:
			'The same van crushed by a stomp at the pilot’s feet (#1335): its shape kept, glass broken, wheels gone, body charcoal',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250&shotcrush=near`,
		frameMs: 48,
		frame: 24,
		camera: 'pilot,9,~150,-22'
	}
} satisfies Record<string, Scenario>;
