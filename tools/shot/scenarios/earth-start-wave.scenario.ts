import { EARTH, type Scenario } from './common.ts';

export const order = 144;

const typed = (keys: string[]) => [
	{ frame: 10, press: ['Escape'] },
	{ frame: 14, click: '#start-wave' },
	{ frame: 16, press: ['Backspace', ...keys] }
];

export default {
	'menu-start-wave': {
		about:
			"The menu's Dev section on Earth, 12 typed in Start on Wave # (#4045), 'Reload to apply' showing",
		query: `${EARTH}&at=chase`,
		steps: typed(['Digit1', 'Digit2']),
		frame: 20,
		hud: true
	},
	'menu-start-wave-refused': {
		about: '...and 0 typed, which is no wave (#4045)',
		query: `${EARTH}&at=chase`,
		steps: typed(['Digit0']),
		frame: 20,
		hud: true
	},
	'earth-start-wave': {
		about: 'An Earth run opened on wave 12, as Start on Wave # does it (#4045): its number on top',
		query: `${EARTH}&at=chase&wave=12`,
		frame: 60,
		hud: true
	}
} satisfies Record<string, Scenario>;
