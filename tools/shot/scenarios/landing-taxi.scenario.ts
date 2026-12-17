import { SHOT_CITY, GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 190;

export default {
	'landing-taxi': {
		about: 'The fighter taxiing on the boulevard after landing, slow, turning wide (#1513)',
		query: `${SHOT_CITY}&at=landing`,
		frame: 360,
		steps: [...GEAR_THROTTLE, { frame: 300, down: ['KeyA'] }],
		camera: 'craft,26,~120,6'
	}
} satisfies Record<string, Scenario>;
