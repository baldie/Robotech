import type { Scenario } from './common.ts';

export const order = 1626;

export default {
	'earth-start-phone': {
		// Neither `intro=0` nor `at=chase`: `biome=earth` alone must clear the title.
		about: 'A start on Earth on a phone (#3302): the world and its HUD, never the title',
		query: 'biome=earth&cityseed=5',
		frame: 30,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
