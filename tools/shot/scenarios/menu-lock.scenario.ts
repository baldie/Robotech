import { type Scenario } from './common.ts';

export const order = 140;

export default {
	'menu-lock': {
		about:
			"The menu tabbed down past the Experimental section's end, 'Lock this device' in view (#1597); with --locked, a friend's menu with no Experimental section",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 12, press: Array.from({ length: 24 }, () => 'Tab') }
		],
		frame: 18,
		hud: true
	}
} satisfies Record<string, Scenario>;
