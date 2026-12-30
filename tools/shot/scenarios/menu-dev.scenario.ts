import { type Scenario } from './common.ts';

export const order = 141;

export default {
	'menu-dev': {
		about:
			"The menu's Dev section on an unlocked device (#2024, #2160): Start in stepped to City Section 2, 'Reload to apply' showing; with --locked, a friend's menu with no Dev section",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#start-biome' }
		],
		frame: 20,
		hud: true
	},
	'menu-timings': {
		about:
			"The menu's Dev section scrolled to Send timings to Mach (#3864), on as David's devices have it",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			// Off and on again: a click brings it into view.
			{ frame: 14, click: '#send-timings' },
			{ frame: 16, click: '#send-timings' }
		],
		frame: 20,
		hud: true
	},
	'menu-full-tank': {
		about:
			"The menu's Dev section on Earth, scrolled to Keep Protoculture full (#4044), switched on",
		query: 'biome=earth&cityseed=5&at=chase&intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#full-tank' }
		],
		frame: 20,
		hud: true
	},
	'earth-full-tank': {
		about:
			"...and the menu shut again: the Cyclone's tank full on the HUD, a third full without it (#4044)",
		query: 'biome=earth&cityseed=5&at=chase&intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#full-tank' },
			{ frame: 18, click: '#resume' }
		],
		frame: 60,
		hud: true
	}
} satisfies Record<string, Scenario>;
