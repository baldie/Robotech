import { EARTH, type Scenario } from './common.ts';

export const order = 1722;

export default {
	'earth-searching-eye': {
		about:
			'Indoors on Earth, an Invid outside peeking in with its searching eye (#3237): its light on the wall',
		query: `${EARTH}&shotpeek=3:1&shotpilot=-142.5:0.3:48:0`,
		camera: '-128:1.7:55,0,288,-3',
		frame: 32,
		frameMs: 100
	}
} satisfies Record<string, Scenario>;
