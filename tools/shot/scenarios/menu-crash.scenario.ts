import { type Scenario } from './common.ts';

export const order = 130;

export default {
	'menu-crash': {
		about:
			"The menu with an error stored on the device (#1429, `?crashtest=run` throws one): its quiet 'Something broke. Report it' line on top",
		query: 'intro=0&crashtest=run',
		steps: [{ frame: 10, press: ['Escape'] }],
		frame: 16,
		hud: true
	}
} satisfies Record<string, Scenario>;
