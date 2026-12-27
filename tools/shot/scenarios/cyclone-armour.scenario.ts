import { EARTH, type Scenario } from './common.ts';

export const order = 1582;

const ride = `${EARTH}&shotdrive=whole`;
/** Transform, pressed once. */
const fold = [
	{ frame: 6, down: ['KeyX'] },
	{ frame: 9, up: ['KeyX'] }
];

/** ...and again once it stands, back into a motorcycle. */
const back = [...fold, { frame: 100, down: ['KeyX'] }, { frame: 103, up: ['KeyX'] }];
/** The change part way (#3298), 0.75 s from end to end: 11 frames a quarter. */
const partWay = (way: string, steps: NonNullable<Scenario['steps']>, from: number) =>
	Object.fromEntries(
		(['quarter', 'half', 'three-quarters'] as const).map((far, i): [string, Scenario] => [
			`cyclone-${way}-${far}`,
			{
				about: `The Cyclone, ${far.replace('-', ' ')} of the way ${way === 'up' ? 'into armour' : 'back to a motorcycle'} (#3298)`,
				query: ride,
				steps,
				frame: from + Math.round((i + 1) * 11.25),
				camera: 'pilot,3.6,-50,-4'
			}
		])
	);

export default {
	...partWay('up', fold, 6),
	...partWay('down', back, 100),
	'cyclone-saddle-phone': {
		about:
			'Riding the Cyclone on a phone, with the Transform button to fold it into armour (#2915)',
		query: ride,
		device: 'phone',
		frame: 30,
		hud: true
	},
	'cyclone-armour-phone': {
		about: 'The Cyclone in armour on a phone: Transform, Fire and Missiles (#2915)',
		query: ride,
		device: 'phone',
		steps: [
			{ frame: 6, touch: { x: 0.8, y: 0.945 } },
			{ frame: 8, touch: 'up' }
		],
		frame: 130,
		hud: true
	},
	'cyclone-armour-folding': {
		about: 'The Cyclone half way into armour round its rider (#2915)',
		query: ride,
		steps: fold,
		frame: 28,
		hud: true
	},
	'cyclone-armour-stands': {
		about: 'The Cyclone in armour, standing in the street (#2915)',
		query: ride,
		steps: fold,
		frame: 130,
		hud: true
	},
	'cyclone-armour-fires': {
		about: 'The Cyclone in armour, firing its gun as it runs (#2915)',
		query: ride,
		steps: [...fold, { frame: 105, down: ['KeyW'] }, { frame: 125, down: ['KeyQ'] }],
		frame: 141,
		camera: 'pilot,3.6,-50,-4'
	},
	'cyclone-armour-missiles': {
		about: 'The Cyclone in armour, its missiles away (#2915)',
		query: ride,
		steps: [...fold, { frame: 125, down: ['KeyZ'] }],
		frame: 143,
		hud: true
	}
} satisfies Record<string, Scenario>;
