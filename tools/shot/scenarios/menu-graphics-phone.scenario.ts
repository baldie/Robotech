import { type Scenario } from './common.ts';

export const order = 143;

export default {
	'menu-graphics-phone': {
		about:
			"The menu's Graphics section on a phone (#2445): no bloom to turn off, City outlines off, 'Reload to apply' showing",
		query: 'intro=0',
		device: 'phone',
		steps: [
			{ frame: 10, tap: '#menu' },
			{ frame: 14, click: '#graphics-outlines' },
			{ frame: 16, press: ['Tab'] }
		],
		frame: 20,
		hud: true
	}
} satisfies Record<string, Scenario>;
