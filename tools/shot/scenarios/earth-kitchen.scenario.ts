import { EARTH, type Scenario } from './common.ts';

export const order = 1522;

export default {
	'earth-kitchen': {
		about: 'A kitchen in a house of the Earth town (#2892), picked over, by daylight alone',
		query: `${EARTH}&shotpilot=19.27:0.3:-26.87:115`,
		frame: 30,
		camera: 'pilot,0,~0'
	},
	'earth-kitchen-phone': {
		about: 'Another kitchen (#2892), on a phone: dark, and still readable',
		query: `${EARTH}&shotpilot=room:kitchen`,
		frame: 30,
		device: 'phone-landscape'
	}
} satisfies Record<string, Scenario>;
