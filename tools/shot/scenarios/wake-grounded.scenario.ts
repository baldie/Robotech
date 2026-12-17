import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 250;

export default {
	'wake-grounded': {
		about:
			"The intruder's wake (#1475): the first wave's lead come down through the hole and walking the streets on its legs; laid only in flight, the wake tails off behind it",
		query: `${SHOT_CITY}&at=chase&death=off`,
		// 250 ms frames: it is down by about 15 s and walking at 22.5 s (frame 90); from its side, so a wake behind it would show.
		frameMs: 250,
		frame: 90,
		camera: 'foe,110,~90,-25'
	}
} satisfies Record<string, Scenario>;
