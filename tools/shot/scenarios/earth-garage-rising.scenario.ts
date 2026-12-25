import { EARTH, type Scenario } from './common.ts';

export const order = 1606;

export default {
	'earth-garage-rising': {
		about: 'A garage door (#2902) half way up from down the street, the pilot’s radar on it',
		query: `${EARTH}&scout=off&shotgarage=on&shotpilot=160:0:0:100`,
		frame: 72,
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
