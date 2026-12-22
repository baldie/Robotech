import { type Scenario } from './common.ts';

export const order = 142;

export default {
	'menu-graphics': {
		about:
			"The menu's Graphics section (#2445): City outlines turned off, 'Reload to apply' showing",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#graphics-outlines' },
			{ frame: 16, press: ['Tab'] }
		],
		frame: 20,
		hud: true
	}
} satisfies Record<string, Scenario>;
