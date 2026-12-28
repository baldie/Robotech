import { EARTH, type Scenario } from './common.ts';

export const order = 1718;

export default {
	'earth-birds': {
		about: 'Birds on the roof beside the start of the Earth town (#3239), sitting',
		query: `${EARTH}&scout=off&birds=on`,
		camera: '-173.5:12.2:-10.3,4.5,120,-12',
		frame: 16
	}
} satisfies Record<string, Scenario>;
