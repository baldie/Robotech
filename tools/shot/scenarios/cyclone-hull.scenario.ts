import { EARTH, type Scenario } from './common.ts';

export const order = 1582.5;

const hit = `${EARTH}&shotdrive=hit`;
const last = `${EARTH}&shotdrive=last`;
/** Transform, pressed once. */
const fold = [
	{ frame: 6, down: ['KeyX'] },
	{ frame: 9, up: ['KeyX'] }
];

export default {
	'cyclone-hull-bike': {
		about: 'The Cyclone ridden, one hit in (#4335): the Hull row alone, two of three ticks lit',
		query: hit,
		frame: 30,
		hud: true
	},
	'cyclone-hull-bike-phone': {
		about: 'The Cyclone ridden on a phone, one hit in (#4335): the Hull row, clear of the buttons',
		query: hit,
		device: 'phone',
		frame: 30,
		hud: true
	},
	'cyclone-hull-armour': {
		about: 'The Cyclone in armour, one hit in (#4335): the same Hull row with missiles and gun',
		query: hit,
		steps: fold,
		frame: 130,
		hud: true
	},
	'cyclone-hull-armour-phone': {
		about: 'The Cyclone in armour on a phone, one hit in (#4335)',
		query: hit,
		device: 'phone',
		steps: [
			{ frame: 6, touch: { x: 0.8, y: 0.945 } },
			{ frame: 8, touch: 'up' }
		],
		frame: 130,
		hud: true
	},
	'cyclone-hull-last': {
		about: 'The Cyclone ridden down to its last hit (#4335): the tick and label flash red',
		query: last,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
