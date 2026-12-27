import { EARTH, SHOT_CITY, type Scenario } from './common.ts';

export const order = 1723;

/** The phone's Accelerate button (#3294), as the thumbs find it. */
export default {
	'accelerate-phone': {
		about:
			'A car on a phone (#3294): the Accelerate button in the thumb column, held, and the hint',
		query: `${SHOT_CITY}&at=chase&death=off&shotdrive=whole`,
		device: 'phone',
		frameMs: 48,
		steps: [{ frame: 6, touch: { at: '#gas' } }],
		frame: 30,
		hud: true
	},
	'accelerate-stopped-phone': {
		about: 'The same car standing (#3294): Accelerate under Get out',
		query: `${SHOT_CITY}&at=chase&death=off&shotdrive=whole`,
		device: 'phone',
		frame: 12,
		hud: true
	},
	'accelerate-cyclone-phone': {
		about: 'The Cyclone on a phone held sideways (#3294): Transform, Fire, Accelerate and Get off',
		query: `${EARTH}&scout=off&shotdrive=whole`,
		device: 'phone-landscape',
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
