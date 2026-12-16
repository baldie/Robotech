import { DRAGON_CITY, type Scenario } from './common.ts';

export const order = 1020;

export default {
	'dragon-room': {
		about:
			"Inside the White Dragon (#1318): lanterns over tables left mid-meal, the till by the door, the kitchen pass at the back, from the pilot's eyes",
		query: `${DRAGON_CITY}&at=chase&whitedragon=on&shotpilot=dragon:room`,
		frame: 24,
		camera: 'pilot,0,~-35,6'
	}
} satisfies Record<string, Scenario>;
