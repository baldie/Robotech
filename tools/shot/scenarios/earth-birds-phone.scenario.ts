import { EARTH, type Scenario } from './common.ts';

export const order = 1720;

export default {
	'earth-birds-phone': {
		about: 'The same, on a phone (#3239)',
		query: `${EARTH}&scout=off&birds=on&shotpilot=-181.5:0:-2.5:0`,
		steps: [
			{ frame: 20, down: ['KeyF'] },
			{ frame: 22, up: ['KeyF'] }
		],
		frame: 90,
		camera: '-173.5:17:-14,24,165,12',
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
