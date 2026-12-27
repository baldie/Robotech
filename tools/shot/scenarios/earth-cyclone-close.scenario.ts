import { EARTH, type Scenario } from './common.ts';
import carried from './earth-cell-fill.scenario.ts';

const fill = carried['earth-cell-fill'];

export const order = 1581;

/** The Cyclone itself (#2910), close: parked by the start, or ridden from there. */
const parked = (camera: string, about: string): Scenario => ({
	about,
	query: `${EARTH}&scout=off`,
	frame: 6,
	camera
});
const ridden = (camera: string | undefined, about: string, turn?: 'KeyA' | 'KeyD'): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole`,
	steps: [{ frame: 2, down: ['ShiftLeft'] }, ...(turn ? [{ frame: 6, down: [turn] }] : [])],
	frame: 10,
	frameMs: 100,
	...(camera ? { camera } : {})
});

export default {
	'cyclone-parked-front': parked(
		'-181.4:0.6:-1.4,3,-55,-8',
		'The Cyclone (#2910) on its stand, its lamps out, from the front'
	),
	'cyclone-parked-back': parked(
		'-181.4:0.6:-1.4,3,55,-14',
		'The Cyclone (#2910) on its stand from behind'
	),
	'cyclone-parked-far': parked(
		'-181.4:0.8:-1.4,45,-90,-3',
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
		'pilot,1.7,~150,-25,0.9',
		"The Cyclone's rider's hands (#2910) on its grips, turning left",
		'KeyA'
	),
	'cyclone-ridden-behind': ridden(undefined, 'The Cyclone (#2910) from its own chase seat'),
	'cyclone-cell': {
		...fill,
		about: 'A cell of Protoculture going into the tank of the Cyclone (#2910), under its lid',
		steps: [...fill.steps, { frame: 152, down: ['KeyF'] }, { frame: 153, up: ['KeyF'] }],
		frame: 158,
		hud: false,
		camera: '-181.4:1:-1.4,1.8,-20,-30'
	},
	'cyclone-wreck': {
		about: 'The Cyclone (#2910) burnt out where it blew',
		query: `${EARTH}&scout=off&shotgarage=on&shotpilot=-181.4:0:3.4:180`,
		frame: 50,
		frameMs: 200,
		camera: '-181.4:0.4:-1.4,3,205,-35'
	}
} satisfies Record<string, Scenario>;
