import { EARTH, type Scenario } from './common.ts';

export const order = 1718;

export default {
	'earth-birds': {
		about: 'Birds on the roof beside the start of the Earth town (#3239), sitting',
		query: `${EARTH}&scout=off&birds=on`,
		camera: '-149.3:8.2:20,4.5,150,-12',
		frame: 16
	}
} satisfies Record<string, Scenario>;
