import { EARTH, type Scenario } from './common.ts';

export const order = 1592;

/** Thrown off the Cyclone (#4093): two steps of the run a frame, as its player sees it or by `camera`. */
const thrown = (
	about: string,
	how: Pick<Scenario, 'query' | 'steps'>,
	frame: number,
	camera: string | null = CHASE
): Scenario => ({
	about: `${about} (#4093)`,
	query: how.query,
	steps: (how.steps ?? []).filter((s) => s.frame < frame),
	frame,
	frameMs: 1000 / 30,
	...(camera ? { camera } : { hud: true })
});
/** From behind them and a little to one side, near the chase camera's height. */
const CHASE = 'pilot,3.2,100,-18';
const SIDE = 'pilot,4.5,180,-8';
const BY_HOUSE = 'pilot,5,60,-12';

/** Riding east at 16 m/s with a Scout at their left, whose claw lands at once. */
const CLAW = { query: `${EARTH}&saddlegun=off&shotbunch=claw` };
/** Floored from where the run starts, and round to the right into the nearest house. */
const CRASH: Pick<Scenario, 'query' | 'steps'> = {
	query: `${EARTH}&saddlegun=off&scout=off&shotdrive=whole`,
	steps: [
		{ frame: 3, down: ['ShiftLeft'] },
		{ frame: 24, down: ['KeyD'] },
		{ frame: 32, up: ['KeyD'] }
	]
};
/** A wheelie held past its balance, then hands off. */
const WHEELIE: Pick<Scenario, 'query' | 'steps'> = {
	query: `${EARTH}&saddlegun=off&scout=off&shotdrive=whole`,
	steps: [
		{ frame: 3, down: ['ShiftLeft'] },
		{ frame: 34, down: ['KeyS'] },
		{ frame: 93, up: ['KeyS', 'ShiftLeft'] }
	]
};

export default {
	'cyclone-thrown-claw': thrown('Clawed off the Cyclone: out of the saddle, tucked', CLAW, 10),
	'cyclone-thrown-crash': thrown('Into a house, hard: thrown back off it', CRASH, 63, BY_HOUSE),
	'cyclone-thrown-crash-roll': thrown('The crash: over along the ground', CRASH, 76, BY_HOUSE),
	'cyclone-thrown-crash-up': thrown('The crash: up on their feet', CRASH, 100, BY_HOUSE),
	'cyclone-thrown-wheelie': thrown('A wheelie gone over: out of the saddle', WHEELIE, 94, SIDE),
	'cyclone-thrown-wheelie-roll': thrown('The wheelie: over beside it', WHEELIE, 106, SIDE)
} satisfies Record<string, Scenario>;
