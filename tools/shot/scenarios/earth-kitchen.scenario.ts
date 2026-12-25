import { EARTH, type Scenario } from './common.ts';

export const order = 1522;

export default {
	'earth-kitchen': {
		about: 'A kitchen in a house of the Earth town (#2892), picked over, by daylight alone',
		query: `${EARTH}&shotpilot=room:kitchen`,
		frame: 30,
		camera: 'pilot,0,~0'
	}
} satisfies Record<string, Scenario>;
