// Pulling a pod off a Flower of Life (#3227) through `stepRun`: the hold, the
// pod in the pilot's hands, and what it is worth.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { placePilot } from '../onfoot/placePilot';
import { hands, use } from '../players/stepWorld.checks';
import { activeHold, driveOffer, heldBy, useOffer, type Run, type RunRules } from '../run';
import { CELLS } from './cells';
import { calling, DECOY } from './decoy';
import {
	after,
	before,
	begin,
	bikeBeside,
	cellBySeized,
	DROP,
	HOLD,
	held,
	last,
	patchOf,
	play,
	PULL_MS,
	pulled,
	rules,
	rulesFor,
	tapped,
	world
} from './flowers.checks';
import { scoutAt } from './scout';
import { at } from './scout.checks';

const POD = { kind: 'cell', pod: true } as const;
const street = patchOf('street');
/** The step of `steps` a plant tore on, in ms from the first; -1 for none. */
const toreAt = (steps: ReturnType<typeof play>) => {
	const k = steps.findIndex((s) => s.flowers);
	return k < 0 ? -1 : k * STEP_MS;
};
const KEY_UP = hands({ exitDown: () => false, exitUp: () => true });
/** `run` with a cell in hand, or a pod. */
const holding = (run: Run, pod: boolean): Run => ({
	...run,
	cells: { ...run.cells!, held: true, ...(pod ? { pod: true as const } : {}) }
});

describe('pulling a pod (#3227)', () => {
	it('takes a two second hold beside a ripe one, and it is in the pilot’s hands', () => {
		const run = before('street');
		expect(useOffer(run, rules)).toBe('pull');
		const steps = pulled(run);
		expect(Math.abs(toreAt(steps) - 2000)).toBeLessThan(50);
		expect(steps.filter((s) => s.flowers).map((s) => s.flowers)).toEqual([
			{ torn: at(street.x, street.z) }
		]);
		const got = last(steps);
		expect(heldBy(got, rules)).toEqual(POD);
		expect(got.flowers?.torn.map((t) => t !== null)).toEqual([0, 1, 2].map((k) => k === street.k));
	});

	it('has a ring that fills all the way round as it is held', () => {
		const steps = pulled(before('street')).filter((s) => !s.run.cells?.pod);
		const rings = steps.map((s) => activeHold(s.run, rules));
		expect(rings.map((h) => h?.action ?? null)).toEqual(steps.map(() => 'pull'));
		const ms = rings.map((h) => h!.heldMs);
		expect(ms).toEqual([...ms].sort((a, b) => a - b));
		expect(ms.at(-1)).toBeGreaterThan(1900);
	});

	it('let go early has done nothing, and the next pull starts over', () => {
		const run = before('street', [scoutAt(world, { x: 60, z: 0 }, 0)]);
		const half = after(run, 1500, held(Infinity));
		expect(half.cells?.pull?.heldMs ?? 0).toBeGreaterThan(1400);
		const off = after(half, 200);
		expect(off.cells?.pull).toBeUndefined();
		expect([heldBy(off, rules), off.flowers]).toEqual([null, run.flowers]);
		expect(off.scouts![0]!.alert.state).toBe('unaware');
		// Nor does a hold with no press of its own go on with it.
		expect(after(off, 3000, HOLD).flowers).toEqual(run.flowers);
		expect(Math.abs(toreAt(pulled(off)) - 2000)).toBeLessThan(50);
	});

	it('walked or turned away from, it is let go', () => {
		const run = before('street');
		const half = after(run, 1000, held(Infinity));
		expect(half.cells?.pull?.patch).toBe(street.k);
		const turned = { ...half, foot: { ...half.foot!, yaw: Math.PI } };
		for (const left of [turned, placePilot(half, rules, at(street.x + 20, street.z), 0)]) {
			const on = after(left, 3000, HOLD);
			expect([on.cells?.pull, on.flowers]).toEqual([undefined, run.flowers]);
		}
	});

	it('wants empty hands, and what lies at the feet takes the tap', () => {
		const full = holding(before('street'), false);
		expect(useOffer(full, rules)).toBe('throw');
		const down = after(full, STEP_MS, DROP);
		expect(useOffer(down, rules)).toBe('pickPull');
		expect(heldBy(tapped(down).run, rules)).toEqual({ kind: 'cell' });
		expect(heldBy(last(pulled(down)), rules)).toEqual(POD);
	});

	it('leaves the tap to a Cyclone beside it, dry or not, and is not done from the saddle', () => {
		const run = before('street');
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const by = bikeBeside(run);
		expect(useOffer(by, rules)).toBe('pull');
		expect(heldBy(last(pulled(by)), rules)).toEqual(POD);
		const riding = tapped(by).run;
		expect(riding.drive?.id).toBe(bike.id);
		expect(last(pulled(riding)).flowers).toEqual(run.flowers);
		const dry = tapped({ ...by, tank: { ...by.tank!, level: 0 } });
		expect([dry.run.drive, dry.cells]).toEqual([undefined, { refused: 'empty' }]);
	});

	it('says a tap gets on the Cyclone beside it, just when one does (#3343)', () => {
		const by = bikeBeside(before('street'));
		const offers = (run: Run, r = rules) => [useOffer(run, r), driveOffer(run, r)];
		expect(offers(before('street'))).toEqual(['pull', null]);
		expect(offers(by)).toEqual(['pull', 'in']);
		// Still said as the pull's ring fills: let go early, it is that tap.
		expect(offers(after(by, 1000, held(Infinity)))).toEqual(['pull', 'in']);
		expect(offers({ ...by, tank: { ...by.tank!, level: 0 } })).toEqual(['pull', null]);
		// Something at the pilot's feet has the tap.
		const lying = bikeBeside(after(holding(before('street'), false), STEP_MS, DROP));
		expect(offers(lying)).toEqual(['pickPull', null]);
		expect(tapped(lying).run.drive).toBeUndefined();
		// `?usekey=old` never taps, so the key put down and let go gets nobody on here.
		const old = rulesFor('&usekey=old');
		const keyed = (r: RunRules) =>
			after(after(by, STEP_MS, { ...use, exitDown: () => true }, r), STEP_MS, KEY_UP, r);
		expect(keyed(rules).drive).toBeTruthy();
		expect(offers(by, old)).toEqual(['pull', null]);
		expect(keyed(old).drive).toBeUndefined();
	});

	it('says so of a dead one too, and of a car beside a cell to throw (#3343)', () => {
		const by = bikeBeside(before('street'));
		const dead = {
			...by,
			cars: by.cars!.map((c) => ({ ...c, health: 0, dead: true as const, blown: true as const }))
		};
		for (const [run, hold] of [
			[dead, 'pull'],
			[cellBySeized(), 'throw']
		] as const) {
			expect([useOffer(run, rules), driveOffer(run, rules)]).toEqual([hold, 'dead']);
			expect(tapped(run).run.drive).toBeTruthy();
		}
	});

	it('leaves the plant bare until it has grown back', () => {
		const got = last(pulled(before('street')));
		expect(heldBy(got, rules)).toEqual(POD);
		const free: Run = { ...got, cells: { ...begin().cells! } };
		const torn = got.flowers!.torn[street.k]!;
		const offer = (ms: number) => useOffer({ ...free, clock: torn + ms }, rules);
		expect([offer(1000), offer(299_000), offer(300_000)]).toEqual([null, null, 'pull']);
		expect(toreAt(pulled(free))).toBe(-1);
	});
});

describe('the pod (#3227)', () => {
	/** The pilot beside the Cyclone where a run leaves it, `level` in its tank. */
	const atBike = (pod: boolean, level: number): Run => {
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const run = placePilot(begin(), rules, at(bike.x, bike.z - 0.9), 0);
		return { ...holding(run, pod), scouts: [], tank: { level, max: CELLS.tank } };
	};
	const poured = (run: Run) => play(run, STEP_MS, use)[0]!;

	it('pours in like a canister and fills most of the tank; what does not fit is lost', () => {
		expect(poured(atBike(true, 0.5)).run.tank!.level).toBeCloseTo(8.5);
		expect(poured(atBike(false, 0.5)).run.tank!.level).toBeCloseTo(3.5);
		const { run, cells } = poured(atBike(true, 5));
		expect([cells, run.tank!.level]).toEqual([{ filled: true }, 10]);
		expect([heldBy(run, rules), run.cells!.pod]).toEqual([null, undefined]);
	});

	it('goes down with G and comes up a pod, and the next canister up is a canister', () => {
		const down = after(holding(before('street'), true), STEP_MS, DROP);
		expect(down.hand!.dropped.at(-1)!.item).toEqual(POD);
		expect([down.cells!.held, down.cells!.pod]).toEqual([false, undefined]);
		expect(heldBy(tapped(down).run, rules)).toEqual(POD);
		// The hand is empty of it: a canister dropped after it is no pod.
		const can = after({ ...down, cells: { ...down.cells!, held: true } }, STEP_MS, DROP);
		expect(can.hand!.dropped.at(-1)!.item).toEqual({ kind: 'cell' });
	});

	it('thrown, calls for twice as long as a canister', () => {
		const calls = (pod: boolean) => {
			const run = placePilot(atBike(pod, 1), rules, at(-60, 0), Math.PI / 2);
			const steps = play(run, 23_000, held(400));
			return (
				STEP_MS *
				steps.filter((s) => s.run.cells!.thrown?.some((c) => calling(c, s.run.clock))).length
			);
		};
		expect(Math.abs(calls(false) - DECOY.callMs)).toBeLessThan(50);
		expect(Math.abs(calls(true) - 2 * DECOY.callMs)).toBeLessThan(50);
	});

	it('is quiet in the hand once the plant has gone quiet', () => {
		const got = last(pulled(before('street')));
		expect(heldBy(got, rules)).toEqual(POD);
		const late = after(placePilot(got, rules, at(-60, 0), 0), 10_500);
		const near = { ...late, scouts: [scoutAt(world, { x: -20, z: 0 }, Math.PI / 2)] };
		expect(after(near, PULL_MS).scouts![0]!.alert.state).toBe('unaware');
	});
});
