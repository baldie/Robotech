import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 320;

export default {
	'car-hit': {
		about:
			'A driven car one hit in (#1497): a thin pale wisp from under its bonnet, the pilot at the wheel',
		query: `${SHOT_CITY}&at=chase&shotdrive=hit&death=off`,
		// 48 ms frames: two seconds of smoke built up.
		frameMs: 48,
		frame: 42,
		camera: 'pilot,10,~140,-25'
	}
} satisfies Record<string, Scenario>;
