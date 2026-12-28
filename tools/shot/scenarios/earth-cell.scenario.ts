import { EARTH, type Scenario } from './common.ts';

export const order = 1590;

export default {
	'earth-cell': {
		about:
			"A cell of Protoculture (#2897) lying against a house in the Earth town, the pilot's radar on it and the Cyclone's tank a third full",
		query: `${EARTH}&scout=off&shotpilot=40.25:0:-10.7:160`,
		frame: 60,
		hud: true
	}
} satisfies Record<string, Scenario>;
