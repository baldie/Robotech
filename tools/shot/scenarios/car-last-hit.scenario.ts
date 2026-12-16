import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 330;

export default {
	'car-last-hit': {
		about:
			'A driven car on its last hit (#1497): thick grey smoke from under its bonnet, the pilot at the wheel',
		query: `${SHOT_CITY}&at=chase&shotdrive=last&death=off`,
		frameMs: 48,
		frame: 42,
		camera: 'pilot,10,~140,-25'
	}
} satisfies Record<string, Scenario>;
