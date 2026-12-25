import { EARTH, type Scenario } from './common.ts';

export const order = 1524;

export default {
	'earth-bedroom': {
		about: 'A bedroom in a house of the Earth town (#2892), picked over, by daylight alone',
		query: `${EARTH}&shotpilot=room:bedroom`,
		frame: 30,
		camera: 'pilot,0,~0'
	}
} satisfies Record<string, Scenario>;
