import { EARTH, type Scenario } from './common.ts';

export const order = 1583;

export default {
	'cyclone-armour-reload-phone': {
		about: 'The Cyclone in armour on a phone, its Missiles button filling as they reload (#3275)',
		query: `${EARTH}&shotdrive=whole`,
		device: 'phone',
		steps: [
			{ frame: 6, touch: { x: 0.8, y: 0.945 } },
			{ frame: 8, touch: 'up' },
			{ frame: 125, touch: { x: 0.8, y: 0.79 } },
			{ frame: 127, touch: 'up' }
		],
		frame: 230,
		hud: true
	}
} satisfies Record<string, Scenario>;
