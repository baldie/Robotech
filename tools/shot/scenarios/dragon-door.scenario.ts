import { DRAGON_CITY, type Scenario } from './common.ts';

export const order = 1010;

export default {
	'dragon-door': {
		about:
			"The White Dragon's street door from the pavement (#1318, Options > Experimental > White Dragon interior): the pilot walks in under its sign",
		query: `${DRAGON_CITY}&at=chase&whitedragon=on&shotpilot=dragon:door`,
		frameMs: 48,
		steps: [{ frame: 8, down: ['KeyW'] }],
		frame: 20,
		camera: 'pilot,0,~0,-6'
	}
} satisfies Record<string, Scenario>;
