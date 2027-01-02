import { EARTH, type Scenario } from './common.ts';

export const order = 144;

const typed = (keys: string[]) => [
	{ frame: 10, press: ['Escape'] },
	{ frame: 14, click: '#start-wave' },
	{ frame: 16, press: keys }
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
	},
	'menu-start-alpha': {
		about:
			"The menu's Dev section on Earth, Start with Alpha Fighter (#4509) switched on, 'Reload to apply' showing",
		query: `${EARTH}&at=chase`,
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#start-alpha' }
		],
		frame: 20,
		hud: true
	},
	'earth-start-alpha': {
		about:
			'An Earth run as Start with Alpha Fighter opens it (#4509): in the jet, before its hangar',
		query: `${EARTH}&at=chase&startalpha=on`,
		frame: 60,
		hud: true
	},
	'earth-start-alpha-up': {
		about: '...and the throttle opened at once: up over the roofs (#4509)',
		query: `${EARTH}&at=chase&startalpha=on`,
		steps: [{ frame: 20, down: ['ArrowUp'] }],
		frame: 200,
		hud: true
	}
} satisfies Record<string, Scenario>;
