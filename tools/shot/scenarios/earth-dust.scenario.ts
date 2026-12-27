import { EARTH, type Scenario } from './common.ts';

export const order = 1584;

/**
 * Dust trails (#3238, Options > Experimental > Dust trails): flat out over the
 * sand past the town's edge, from ahead of the Cyclone looking back down its
 * tail, and from the side. `-off` is today's, the same ride.
 */
const RIDE = `${EARTH}&at=edge&shotdrive=whole`;
const flatOut = (about: string, query: string, camera: string | undefined, frame = 160) =>
	({
		about,
		query,
		steps: [{ frame: 5, down: ['KeyW', 'ShiftLeft'] }],
		frame,
		frameMs: 33,
		...(camera ? { camera } : { hud: true })
	}) satisfies Scenario;
const BACK = 'pilot,7,~200,-12';
const SIDE = 'pilot,120,~55,-9';

export default {
	'earth-dust': flatOut(
		'Dust trails (#3238, `?dusttrails=on`): the Cyclone flat out on the sand, looking back down its cone of dust',
		`${RIDE}&dusttrails=on`,
		BACK
	),
	'earth-dust-off': flatOut(
		'Dust trails off (#3238): the same ride looking back, today’s',
		RIDE,
		BACK
	),
	'earth-dust-side': flatOut(
		'Dust trails (#3238): the whole cone from the side, small at the wheel and wide at the far end',
		`${RIDE}&dusttrails=on`,
		SIDE
	),
	'earth-dust-seat': flatOut(
		"Dust trails (#3238): from the player's own seat, the road ahead clear",
		`${RIDE}&dusttrails=on`,
		undefined
	)
} satisfies Record<string, Scenario>;
