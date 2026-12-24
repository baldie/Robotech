import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 445;

/**
 * The gravity slider (#2848). The same Battloid fires and hops from the same
 * spot at each setting, which the menu's own slider sets first, live: End is
 * the slider's most (3.0x), Home its least (0.5x). Shot on the same frame, so
 * the heavier the pull the lower the mech and its brass are.
 */
const STREET = `${SHOT_CITY}&at=backtohull&death=off`;
const SIDE = 'craft,45,~100,-4';
const set = (key?: string) => [
	{ frame: 10, press: ['Escape'] },
	...(key
		? [
				{ frame: 14, click: '#gravity' },
				{ frame: 16, press: [key] }
			]
		: []),
	{ frame: 40, click: '#resume' },
	{ frame: 60, down: ['KeyQ'] },
	{ frame: 70, down: ['Space'] },
	{ frame: 74, up: ['Space'] }
];
const fall = (about: string, key?: string): Scenario => ({
	about: `The gravity slider (#2848) at ${about}: a Battloid firing, 1.2 s after its hop, from its right`,
	query: STREET,
	steps: set(key),
	frame: 142,
	camera: SIDE
});

export default {
	'gravity-menu': {
		about: 'The gravity slider in the menu (#2848), moved off 1.0x, its Reset beside it',
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#gravity' }
		],
		frame: 20,
		hud: true
	},
	'gravity-low': fall('0.5x', 'Home'),
	'gravity-base': fall('1.0x'),
	'gravity-high': fall('3.0x', 'End')
} satisfies Record<string, Scenario>;
