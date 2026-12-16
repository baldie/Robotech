import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 10;

export default {
	'window-glint': {
		about:
			'Window dolls (#1483, Options > Experimental): from the cockpit of a Guardian stood across the street from the first window doll, its glint in the second-floor window. window-glint-fly is the fighter low there',
		query: `${SHOT_CITY}&windowdolls=on&at=windowdollfar`,
		frame: 40,
		// From the cockpit: the chase seat puts Guardian's back over the glint.
		camera: 'craft,0,~0,-3,2'
	}
} satisfies Record<string, Scenario>;
