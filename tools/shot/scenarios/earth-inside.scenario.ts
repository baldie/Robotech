import { EARTH, type Scenario } from './common.ts';

export const order = 1520;

export default {
	'earth-inside': {
		about: 'Inside a house of the Earth town (#2889)',
		query: `${EARTH}&shotpilot=room:living`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
