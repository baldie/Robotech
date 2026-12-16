import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 20;

export default {
	'window-glint-fly': {
		about:
			'Window dolls (#1483): from the cockpit of the fighter low across the street from the glinting window',
		query: `${SHOT_CITY}&windowdolls=on&at=windowdollfly`,
		frame: 12,
		// From the cockpit: the chase seat puts the fighter over the glint.
		camera: 'craft,0,~0,-14,1'
	}
} satisfies Record<string, Scenario>;
