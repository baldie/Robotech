// What the mines' test and its sweep share (#2901).
import { expect } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { stepRun } from '../run';
import type { Run, RunInput, RunRules, RunStep } from '../run';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { MINE, type Mine } from './mines';
import { scoutAt, scoutUp } from './scout';
import { dataOf, townOf } from './scout.checks';

export const { sim, world } = townOf(5);
// With the captures' two lying at the start: a played run buys its own at a truck (#2903).
export const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `&shotmines=on${more}`), code, { sim });
export const rules = rulesFor();
/** A run of the town with nobody in it but the pilot. */
export function begin(r = rules): Run {
	const run = startRun(r, { from: 'deck', speed: 0, stages: [] });
	expect(run.mines, 'the town has mines').toBeDefined();
	return { ...run, scouts: [] };
}
/** The mines lying about unset: the town's cells (#2897) lie there too. */
export const lyingIn = (run: Run) => run.hand!.dropped.filter((d) => d.item.kind === 'mine');
export const STAND = hands();
export const HOLD = hands({ exitHeld: () => true });
export const DROP = hands({ drop: () => true });
export const FORWARD = hands({
	foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, gas: true })
});

export function play(
	run: Run,
	ms: number,
	input: RunInput | ((t: number) => RunInput) = STAND,
	r = rules
) {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms / STEP_MS; t++) {
		const step = stepRun(run, typeof input === 'function' ? input(t) : input, r);
		steps.push(step);
		run = step.run;
	}
	return steps;
}
export const after = (...args: Parameters<typeof play>): Run => play(...args).at(-1)!.run;
export const blew = (steps: readonly RunStep[]) => steps.flatMap((s) => s.mines?.blew ?? []);

/** The pilot at (x, z) with a mine in hand. */
export const holding = (x: number, z: number, yaw = 0, run = begin()): Run => {
	const at = placePilot(run, rules, { x, y: 0, z }, yaw);
	return { ...at, mines: { ...at.mines!, held: true } };
};
/** `run` with mines planted at `spots`, long enough ago to be armed unless `ago` says. */
export const planted = (run: Run, spots: readonly Vec3[], ago: number = MINE.armMs): Run => ({
	...run,
	mines: {
		held: false,
		set: spots.map((at, id): Mine => ({ id, at, yaw: 0, setAt: run.clock - ago })),
		next: spots.length
	}
});
export const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z });
/** The pilot far out on the sand, in nobody's way. */
export const FAR = at(-420, -300);
export const away = (run = begin()) => placePilot(run, rules, FAR, 0);

/** One mine a doorway, by every `every`th door on the street: each kills the Invid that comes after a pilot inside. */
export function doorwayMines(every: number): void {
	const doors = sim.layout.buildings
		.flatMap((_, house) => streetDoorsOf(sim.layout, house).map((door) => ({ house, door })))
		.filter(({ door }) => door.street && !door.back && door.y0 < 1);
	expect(doors.length).toBeGreaterThan(12);
	const empty = away();
	// On the sill, and up to a step inside, as the hand puts one down.
	const silent = doors
		.filter((_, k) => k % every === 0)
		.flatMap(({ house, door }) =>
			[0.1, 0.6, 0.9].flatMap((deep) => {
				const [ox, oz] = door.out;
				const mid = { x: (door.a[0] + door.b[0]) / 2, z: (door.a[1] + door.b[1]) / 2 };
				const inDoor = at(mid.x - ox * deep, mid.z - oz * deep, door.y0);
				// It goes to the door: it was shot from there.
				const s = scoutAt(world, { x: mid.x + ox * 9, z: mid.z + oz * 9 }, 0);
				const going = { ...s, alert: { ...s.alert, state: 'heard' as const, at: inDoor } };
				const steps = play({ ...planted(empty, [inDoor]), scouts: [going] }, 4500);
				const killed = blew(steps).length === 1 && !scoutUp(steps.at(-1)!.run.scouts![0]!);
				return killed ? [] : [`house ${house}, ${deep} m in`];
			})
		);
	expect(silent).toEqual([]);
}
