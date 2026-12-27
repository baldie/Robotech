import { EARTH, type Scenario } from './common.ts';

export const order = 1722;

export default {
	'earth-searching-eye': {
		about:
			'Indoors on Earth, an Invid outside peeking in with its searching eye (#3237): its light on the wall',
		query: `${EARTH}&searchingeye=on&shotpeek=8:1&shotpilot=-111.5:0.3:40:0`,
		camera: '-99.5:1.4:42,4.6,294,-3',
		frame: 32,
		frameMs: 100
	}
} satisfies Record<string, Scenario>;
