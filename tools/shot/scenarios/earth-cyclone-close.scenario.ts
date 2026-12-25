import { EARTH, type Scenario } from './common.ts';

export const order = 1581;

/** The Cyclone itself (#2910), close: parked by the start, or ridden from there. */
const parked = (camera: string, about: string): Scenario => ({
	about,
	query: `${EARTH}&scout=off`,
	frame: 6,
	camera
});
const ridden = (camera: string, about: string, turn?: 'KeyA' | 'KeyD'): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole`,
	steps: [
		{ frame: 2, down: ['KeyW'] },
		...(turn ? [{ frame: 6, down: [turn] as const }] : [])
	],
	frame: 11,
	frameMs: 100,
	camera
});

export default {
	'cyclone-parked-front': parked(
		'-181.4:0.8:0,2.6,-75,-8',
		'The Cyclone (#2910) on its stand, its lamps out, from the front'
	),
	'cyclone-parked-back': parked(
		'-181.4:0.8:0,2.6,110,-16',
		'The Cyclone (#2910) on its stand from behind'
	),
	'cyclone-parked-far': parked(
		'-181.4:0.8:0,45,-90,-3',
		'The Cyclone (#2910) parked and dark, from down the street'
	),
	'cyclone-ridden-front': ridden(
		'pilot,3,~160,-6',
		'The Cyclone (#2910) ridden, its lamps lit, hands on the grips'
	),
	'cyclone-ridden-far': ridden(
		'pilot,45,~180,-3',
		'The Cyclone (#2910) ridden with its lamps lit, from up the street'
	),
	'cyclone-ridden-turn': ridden(
		'pilot,2.2,~40,-35',
		'The Cyclone (#2910) turning right, the hands gone round with the bars',
		'KeyD'
	),
	'cyclone-grips': ridden(
		'pilot,1.3,~100,-15,0.35',
		"The Cyclone's rider's hands (#2910) on its grips, turning left",
		'KeyA'
	),
	'cyclone-ridden-behind': ridden('game', 'The Cyclone (#2910) from its own chase seat')
	'cyclone-wreck': {
		about: 'The Cyclone (#2910) burnt out where it blew',
		query: `${EARTH}&scout=off&shotgarage=on&shotpilot=-181.4:0:3.4:180`,
		frame: 44,
		frameMs: 200,
		camera: '-181.4:0.5:0,3,60,-20'
	}
} satisfies Record<string, Scenario>;
