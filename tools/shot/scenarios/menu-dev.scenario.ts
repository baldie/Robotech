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
	}
} satisfies Record<string, Scenario>;
