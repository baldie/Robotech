import { EARTH, type Scenario } from './common.ts';

export const order = 1526;

export default {
	'earth-lookout': {
		about: 'Out of a broken window of a dark house in the Earth town (#2892), onto the street',
		query: `${EARTH}&shotpilot=-101.75:0.3:40.6:165`,
		frame: 30,
		camera: 'pilot,0,~0'
	}
} satisfies Record<string, Scenario>;
