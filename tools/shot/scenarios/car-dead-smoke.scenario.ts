import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 340;

export default {
	'car-dead-smoke': {
		about:
			'A driven car that died under the pilot (#1497): the dented wreck keeps pouring dark smoke from its bonnet',
		query: `${SHOT_CITY}&at=chase&shotdrive=dying&death=off`,
		frameMs: 48,
		frame: 42,
		camera: 'pilot,10,~140,-25'
	}
} satisfies Record<string, Scenario>;
