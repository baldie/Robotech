import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 10;

export default {
	'window-glint-phone': {
		about:
			'Window dolls (#1840): window-glint on a phone, the Guardian across the street from the flashing glint. Add --frames for the flash on and off',
		query: `${SHOT_CITY}&at=windowdollfar`,
		frame: 40,
		camera: 'craft,0,~0,-3,2',
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
