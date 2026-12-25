import { EARTH, type Scenario } from './common.ts';

export const order = 1521;

export default {
	'earth-window': {
		about: "From the pilot's eyes in a house of the Earth town, looking out (#2890)",
		query: `${EARTH}&shotpilot=room:living&shotcam=pilot,0,~0,2`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
