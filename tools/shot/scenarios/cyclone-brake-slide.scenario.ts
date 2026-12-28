import { EARTH, type Scenario } from './common.ts';

export const order = 1589;

/** The brake slide (#3587): flat out from frame 5, then brake and right together from frame 50. The eye stands to the street, not the bike. */
const ride = (
	about: string,
	frame: number,
	camera: string | null = 'pilot,6,190,-14',
	more = '&brakeslide=on'
): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole${more}`,
	steps: [
		{ frame: 5, down: ['ShiftLeft'] },
		{ frame: 50, up: ['ShiftLeft'], down: ['KeyS', 'KeyD'] }
	],
	frame,
	...(camera ? { camera } : { hud: true })
});
/** The same over the sand past the town's edge, a frame twice as long. */
const sand = (about: string, frame: number, camera: string | null, more = '&brakeslide=on') =>
	({
		about,
		query: `${EARTH}&at=edge&scout=off&shotdrive=whole${more}`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 130, up: ['ShiftLeft'], down: ['KeyS', 'KeyD'] }
		],
		frame,
		frameMs: 33,
		...(camera ? { camera } : { hud: true })
	}) satisfies Scenario;

export default {
	'cyclone-brake-slide': ride(
		'The Cyclone side on to the way it is going, on the road (#3587)',
		92
	),
	'cyclone-brake-slide-marks': ride(
		'Slid right round and stopped: the marks of both tyres on the road (#3587)',
		120,
		'pilot,14,~150,-28'
	),
	'cyclone-brake-slide-sand': sand(
		'Sliding round on the sand, the dust fanning off its whole side (#3587)',
		146,
		'pilot,9,~120,-9'
	),
	'cyclone-brake-slide-seat': sand(
		'The end of the slide from its own seat: facing back the way it came (#3587)',
		158,
		null
	),
	'cyclone-brake-slide-off': ride(
		'The same hands with the slide toggled off: it brakes and curves (#3587)',
		76,
		'pilot,6,190,-14',
		''
	)
} satisfies Record<string, Scenario>;
