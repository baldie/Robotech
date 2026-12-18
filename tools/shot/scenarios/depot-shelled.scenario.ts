import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 627;

export default {
	'depot-shelled': {
		about:
			"City 5's first depot given a building's last leg of rounds (#1955): it stands untouched, no smoke, no fire, no tremor (on main it burned)",
		query: `${SHOT_CITY}&shotruin=49:lastleg`,
		// 100 ms frames: 4 s on, as the ruin stages' shots, the smoke risen if it were hurt.
		frameMs: 100,
		frame: 40,
		camera: '-963.3:6:-98,45,200,-8'
	}
} satisfies Record<string, Scenario>;
