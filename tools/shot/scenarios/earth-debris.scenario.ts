import { EARTH, type Scenario } from './common.ts';

export const order = 1583;

const ride = `${EARTH}&scout=off&shotdrive=whole`;
const go = { frame: 5, down: ['ShiftLeft'] };

export default {
	'earth-debris-ahead': {
		about: 'A barricade across the main street (#3270), as whoever rides the Cyclone at it sees it',
		query: ride,
		steps: [go],
		frame: 87,
		frameMs: 48,
		hud: true
	},
	'earth-debris-breaks': {
		about: 'The same barricade the moment the saddle gun breaks it (#3270)',
		query: ride,
		steps: [go, { frame: 88, press: ['KeyZ'] }],
		frame: 90,
		frameMs: 48,
		hud: true
	},
	'earth-debris-phone': {
		about: 'On a phone (#3270): the barricade ahead, and the Fire button to clear it',
		query: ride,
		steps: [go],
		frame: 87,
		frameMs: 48,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
