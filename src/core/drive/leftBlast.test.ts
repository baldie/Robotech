/**
 * The Destroid's barrage and a car blowing up hurt a car the player drove and
 * left (#2882), as they hurt one the city parked (#479): on a real city's run,
 * through `stepRun` and through `stepWorld` with two in the world.
 */
import { describe, expect, it } from 'vitest';
import { CAR_BLAST } from '../city/carBlast';
import type { StreetSim } from '../city/street';
import { STEP_MS } from '../loop';
import { afoot, calm, deathless, go, hands, kinds, start, two } from '../players/stepWorld.checks';
import { cutWatching } from '../beacon/cutscene';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import type { MovedCar } from './drive';
import { FUSE } from './carFuse.checks';
import { leftWhere, loneCar } from './runOver.checks';

const target = loneCar(calm);
const { cars } = calm.drive!;
/** Another car altogether: the one the player left. */
const other = cars.find((c) => c.id !== target.id && c.cls === target.cls)!;

/** Car `other` left with its near side `gap` m from `at`, along x. */
const leftBeside = (at: { x: number; y: number; z: number }, gap: number): MovedCar => ({
	...leftWhere(calm, other.id),
	x: at.x + other.hw + gap,
	y: at.y,
	z: at.z,
	heading: 0
});
const carIn = (run: { readonly cars?: Run['cars'] | undefined }, id = other.id) =>
	run.cars?.find((c) => c.id === id);

function on(run: Run, ms: number, rules: RunRules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		steps.push(stepRun(run, hands(), rules));
		run = steps.at(-1)!.run;
	}
	return steps;
}

/** Car `target`, moved and left where it stood, its fuse two steps from its end. */
const aboutToBlow = (run: Run): MovedCar => ({
	...leftWhere(calm, target.id),
	health: 0,
	dead: true,
	burning: { until: run.clock + 2 * STEP_MS - 1 }
});

describe('a car the player left, beside a car that blows (#2882)', () => {
	const base = afoot(calm);
	const blowing = (gap: number): Run => ({
		...base,
		cars: [aboutToBlow(base), leftBeside(target, gap)]
	});

	it('a moved one: it burns, and blows in its turn, a fuse on', () => {
		const steps = on(blowing(2), FUSE + 500, calm);
		const blew = steps.flatMap((s) => (s.carBlasts ?? []).map((b) => [b.id, s.run.clock] as const));
		expect(blew.map(([id]) => id)).toEqual([target.id, other.id]);
		const apart = blew[1]![1] - blew[0]![1];
		expect(apart).toBeGreaterThanOrEqual(FUSE);
		expect(apart).toBeLessThan(FUSE + 3 * STEP_MS);
		// One hit, on the car left there: neither wreck rings from its own blast or the other's.
		expect(steps.flatMap((s) => (s.cars ?? []).map((c) => c.id))).toEqual([other.id]);
	});

	it('a moved one out of reach: nothing', () => {
		const run = on(blowing(CAR_BLAST.missileReach + 0.5), 200, calm).at(-1)!.run;
		expect(carIn(run, target.id)).toMatchObject({ blown: true });
		expect(carIn(run)).toEqual(leftBeside(target, CAR_BLAST.missileReach + 0.5));
	});

	it('a parked one: it burns', () => {
		const street = calm.street as StreetSim;
		const key = street.placements.findIndex((p) => p.x === target.x && p.z === target.z);
		const now = base.street!;
		const fuses = [{ key, fuse: { until: base.clock + 2 * STEP_MS - 1 } }];
		const run: Run = {
			...base,
			cars: [leftBeside(target, 2)],
			street: { ...now, damage: { ...now.damage, fuses } }
		};
		const steps = on(run, 200, calm);
		expect(steps.flatMap((s) => (s.street?.blasts ?? []).map((b) => b.id))).toEqual([key]);
		expect(carIn(steps.at(-1)!.run)).toMatchObject({ health: 0, dead: true });
		expect(carIn(steps.at(-1)!.run)!.burning).toBeDefined();
	});

	it('in a world of two: hurt once, told once', () => {
		const run = blowing(2);
		const out = go(
			{ ...two(run, base), cars: run.cars! },
			12,
			{ ada: hands(), ben: hands() },
			calm
		);
		expect(kinds(out.events, 'carBlasts')).toHaveLength(1);
		expect(kinds(out.events, 'cars').flatMap((e) => e.said as { id: number }[])).toHaveLength(1);
		expect(carIn(out.world)).toMatchObject({ health: 0, dead: true });
	});
});

describe('a car the player left, under the barrage (#2882)', () => {
	const strike = (pose: 'strike' | 'cut') =>
		start(deathless, { kind: 'beacon', pose, fireIn: 1, shot: 'impact' });
	/** Where the first round lands on `run`, and whether under the cutscene. */
	const firstRound = (run: Run) => {
		for (let i = 0; i < 1500; i++) {
			const out = stepRun(run, hands(), deathless);
			const at = out.beacon?.landed?.[0];
			if (at) return { at, cut: cutWatching(out.run.beacon, out.run.clock) };
			run = out.run;
		}
		throw new Error('no round landed');
	};

	it('burns, landed on under the Destroid’s cutscene', () => {
		const run = strike('cut');
		const { at, cut } = firstRound(run);
		expect(cut).toBe(true);
		const steps = on({ ...run, cars: [leftBeside(at, 2)] }, 20_000, deathless);
		expect(steps.some((s) => carIn(s.run)!.burning)).toBe(true);
	});

	it('burns in a world of two', () => {
		const run = strike('strike');
		const left = [leftBeside(firstRound(run).at, 2)];
		const inputs = { ada: hands(), ben: hands() };
		const out = go({ ...two(run, afoot(deathless)), cars: left }, 600, inputs, deathless);
		expect(out.world.beacon!.strike!.landed).toBeGreaterThan(0);
		expect(carIn(out.world)).toMatchObject({ health: 0, dead: true });
	});
});
