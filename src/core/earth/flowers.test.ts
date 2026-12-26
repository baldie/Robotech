// The Flowers of Life (#3227), played through `stepRun`: the hold that pulls a
// pod, what the Invid make of the plant tearing, and what a pod is worth.
import { describe, expect, it } from 'vitest';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import {
	activeHold,
	heldBy,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { citySim } from '../city/simCity';
import { CELLS } from './cells';
import { calling, DECOY } from './decoy';
import { atFlowers, crying, FLOWERS, grown, type PatchKind } from './flowers';
import { checkFlowers } from './flowers.checks';
import { INVID_WAVES } from './invidWaves';
import { scoutAt, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';
import { invidCount } from './waveCounts';

const { sim, world } = townOf(5);
const rulesFor = (more = ''): RunRules => buildCityRules(dataOf(5, more), code, { sim });
const rules = rulesFor();
const patches = sim.layout.flowers ?? [];
const kindOf = (kind: PatchKind) => patches.findIndex((p) => p.kind === kind);
const STREET = kindOf('street');
const STAND = hands();
const HOLD = hands({ exitHeld: () => true });
const TAP = hands({ exitTap: () => true });
const DROP = hands({ drop: () => true });

function play(
	run: Run,
	ms: number,
	input: RunInput | ((t: number) => RunInput) = STAND,
	r = rules
): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms / STEP_MS; t++) {
		steps.push(stepRun(run, typeof input === 'function' ? input(t) : input, r));
		run = steps.at(-1)!.run;
		if (run.death.mia) break;
	}
	return steps;
}
const last = (steps: readonly RunStep[]) => steps.at(-1)!.run;
const after = (...args: Parameters<typeof play>): Run => last(play(...args));

/** The pilot beside patch `k`, facing it, hands empty; `scouts` about. */
function beside(k: number, scouts: readonly Scout[] = [], r = rules, from?: Run): Run {
	const p = patches[k]!;
	const run = from ?? startRun(r, { from: 'deck', speed: 0, stages: [] });
	return { ...placePilot(run, r, at(p.x, p.z - 2), 0), scouts };
}
/** The Use pressed and held for `ms` from the press, as the input record tells it. */
const press = (ms: number) => (t: number) =>
	t === 0 ? use : t * STEP_MS < HOLDS.press ? STAND : t * STEP_MS < ms ? HOLD : STAND;
const pulled = (run: Run, r = rules): RunStep[] => play(run, HOLDS.pull + 100, press(1e9), r);
/** Away from patch `k` and out of everyone's sight and claws, for what comes to the plant. */
const gone = (run: Run, r = rules): Run => placePilot(run, r, at(0, -400), 0);

describe('where they grow (#3227)', () => {
	it('is spread round the town, in nobody’s way, whatever has come down', () => {
		for (const seed of [1, 5, 42]) checkFlowers(seed);
	});

	it('moves nothing else in the town, and leaves no canister among the vines', () => {
		const data = dataOf(5, '&flowers=off');
		const bare = citySim(data.search, 5, { lowPower: false, graze: data.graze });
		const { flowers, ...rest } = sim.layout;
		expect(flowers).toHaveLength(3);
		expect(bare.layout).toEqual(rest);
		const off = buildCityRules(data, code, { sim: bare });
		expect(off.flowers).toBeNull();
		const run = startRun(off, { from: 'deck', speed: 0, stages: [] });
		expect(run.flowers).toBeUndefined();
		for (const s of rules.cells!.spots) expect(atFlowers(patches, s.x, s.z)).toBe(false);
	});
});

describe('pulling a pod (#3227)', () => {
	it('takes about two seconds of the Use, and puts it in the pilot’s hands', () => {
		const run = beside(STREET);
		expect(useOffer(run, rules)).toBe('pull');
		const steps = pulled(run);
		const k = steps.findIndex((s) => s.flowers);
		expect(k * STEP_MS).toBeGreaterThan(HOLDS.pull - 60);
		expect(k * STEP_MS).toBeLessThan(HOLDS.pull + 60);
		const { x, z } = patches[STREET]!;
		expect(steps[k]!.flowers).toEqual({ torn: at(x, z) });
		// The ring fills over the whole of it.
		const fills = steps.slice(0, k).map((s) => activeHold(s.run, rules)?.heldMs ?? 0);
		expect(activeHold(steps[0]!.run, rules)?.action).toBe('pull');
		expect(fills).toEqual([...fills].sort((a, b) => a - b));
		const got = last(steps);
		expect(heldBy(got, rules)).toEqual({ kind: 'cell', pod: true });
		expect(got.flowers!.torn[STREET]).toBe(steps[k]!.run.clock);
		// Full hands, and nothing more to pull.
		expect(activeHold(got, rules)).toBeNull();
		expect(steps.filter((s) => s.flowers)).toHaveLength(1);
	});

	it('does nothing let go early, and starts over', () => {
		const scout = scoutAt(world, { x: 60, z: 0 }, 0);
		const run = beside(STREET, [scout]);
		const early = after(run, HOLDS.pull + 200, press(HOLDS.pull - 150));
		expect(early.flowers).toEqual(run.flowers);
		expect(early.cells!.pull).toBeUndefined();
		expect([heldBy(early, rules), early.scouts![0]!.alert.state]).toEqual([null, 'unaware']);
		// Nor does holding on without a new press go on with it, nor a tap.
		expect(after(early, 3000, HOLD).flowers).toEqual(run.flowers);
		const tap = after(after(run, STEP_MS, use), STEP_MS, TAP);
		expect([tap.cells!.pull, heldBy(tap, rules)]).toEqual([undefined, null]);
		const steps = pulled(early);
		const k = steps.findIndex((s) => s.flowers);
		expect(k * STEP_MS).toBeGreaterThan(HOLDS.pull - 60);
		// Walked away from, it is let go too.
		const half = after(run, 1000, press(1e9));
		const off = after(gone(half), 2000, HOLD);
		expect([off.cells!.pull, off.flowers]).toEqual([undefined, run.flowers]);
	});

	it('needs empty hands and to face it, and what lies at the feet takes the tap', () => {
		const run = beside(STREET);
		const full = { ...run, cells: { ...run.cells!, held: true } };
		expect(useOffer(full, rules)).toBe('throw');
		expect(useOffer({ ...run, foot: { ...run.foot!, yaw: Math.PI } }, rules)).toBeNull();
		const down = after(full, STEP_MS, DROP);
		expect(useOffer(down, rules)).toBe('pickPull');
		const picked = after(after(down, STEP_MS, use), STEP_MS, TAP);
		expect(heldBy(picked, rules)).toEqual({ kind: 'cell' });
		expect(heldBy(last(pulled(down)), rules)).toEqual({ kind: 'cell', pod: true });
	});

	it('leaves the tap to the Cyclone standing beside it, but not one with nothing in its tank', () => {
		const run = beside(STREET);
		const p = run.foot!.position;
		const cars = run.cars!.map((c, k) => (k ? c : { ...c, x: p.x + 0.9, z: p.z }));
		const by = { ...run, cars };
		expect(useOffer(by, rules)).toBe('pull');
		const tap = (r: Run) => play(after(r, STEP_MS, use), STEP_MS, TAP)[0]!;
		expect(tap(by).run.drive?.cls).toBe('cyclone');
		const dry = tap({ ...by, tank: { ...by.tank!, level: 0 } });
		expect([dry.run.drive ?? null, dry.cells]).toEqual([null, { refused: 'empty' }]);
		expect(heldBy(last(pulled(by)), rules)).toEqual({ kind: 'cell', pod: true });
	});

	it('leaves it bare until it has grown back, about five minutes on', () => {
		const got = last(pulled(beside(STREET)));
		const bare: Run = { ...got, cells: { ...got.cells!, held: false } };
		expect(useOffer(bare, rules)).toBeNull();
		const torn = bare.flowers!.torn[STREET]!;
		expect(grown(bare.flowers, STREET, torn + FLOWERS.growMs / 2)).toBeCloseTo(0.5);
		const late = (clock: number) => useOffer({ ...bare, clock }, rules);
		expect(late(torn + FLOWERS.growMs - 1000)).toBeNull();
		expect(late(torn + FLOWERS.growMs)).toBe('pull');
	});
});

describe('what a pod is worth (#3227)', () => {
	const holding = (pod: boolean): Run => {
		const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		return {
			...placePilot(run, rules, at(bike.x, bike.z - 0.9), 0),
			scouts: [],
			tank: { level: 0.5, max: CELLS.tank },
			cells: { ...run.cells!, held: true, ...(pod ? { pod: true as const } : {}) }
		};
	};

	it('fills most of the tank, and what does not fit is lost', () => {
		const filled = (run: Run) => play(run, STEP_MS, use)[0]!;
		expect(filled(holding(true)).run.tank!.level).toBeCloseTo(0.5 + FLOWERS.pod);
		expect(filled(holding(false)).run.tank!.level).toBeCloseTo(0.5 + CELLS.cell);
		const near = { ...holding(true), tank: { level: 5, max: CELLS.tank } };
		const { run } = filled(near);
		expect(run.tank!.level).toBe(CELLS.tank);
		expect([heldBy(run, rules), run.cells!.pod]).toEqual([null, undefined]);
	});

	it('goes down with G and comes up again a pod, never one of the town’s canisters', () => {
		const run = { ...holding(true), foot: beside(STREET).foot! };
		const down = after(run, STEP_MS, DROP);
		expect(down.cells!.pod).toBeUndefined();
		expect(down.hand!.dropped.at(-1)!.item).toEqual({ kind: 'cell', pod: true });
		const up = after(after(down, STEP_MS, use), STEP_MS, TAP);
		expect(heldBy(up, rules)).toEqual({ kind: 'cell', pod: true });
	});

	it('thrown, calls for twice as long as a canister', () => {
		const calls = (pod: boolean) => {
			const run = placePilot(holding(pod), rules, at(-60, 0), Math.PI / 2);
			const steps = play(run, 25_000, press(HOLDS.throw + 50));
			const on = steps.filter((s) => s.run.cells!.thrown?.some((c) => calling(c, s.run.clock)));
			return on.length * STEP_MS;
		};
		expect(Math.abs(calls(false) - DECOY.callMs)).toBeLessThan(100);
		expect(Math.abs(calls(true) - DECOY.callMs * FLOWERS.thrown)).toBeLessThan(100);
	});

	it('is quiet in the hand', () => {
		const scout = scoutAt(world, { x: 60, z: 0 }, Math.PI / 2);
		const run = { ...placePilot(holding(true), rules, at(-60, 0), 0), scouts: [scout] };
		expect(after(run, 3000).scouts![0]!.alert.state).toBe('unaware');
	});
});

describe('the plant tearing (#3227)', () => {
	it('turns every Invid in town at once, and each comes to it and searches there', () => {
		const spots = [
			{ x: -180, z: 0 },
			{ x: 185, z: 0 },
			{ x: 90, z: 100 },
			{ x: -90, z: -110 }
		];
		for (const [k, p] of patches.entries()) {
			const scouts = spots.map((s, i) => scoutAt(world, s, i, i + 1));
			const steps = pulled(beside(k, scouts));
			const torn = steps.findIndex((s) => s.flowers);
			const heard = steps
				.slice(torn)
				.findIndex((s) => s.run.scouts!.every((s2) => s2.alert.state === 'heard'));
			expect(heard, `${p.kind}, all at once`).toBeGreaterThanOrEqual(0);
			expect(heard, `${p.kind}, all at once`).toBeLessThan(3);
			const near = scouts.map(() => Infinity);
			const looked = scouts.map(() => 0);
			for (const { run } of play(gone(last(steps)), 70_000))
				run.scouts!.forEach((s, i) => {
					near[i] = Math.min(near[i]!, apart(s.position, p));
					if (apart(s.position, p) < 60) looked[i] = Math.max(looked[i]!, s.mind.looked.length);
				});
			for (const d of near) expect(d, `${p.kind}, gets there`).toBeLessThan(16);
			// Not all of them find somewhere new to look: they share the places out.
			expect(looked.filter((n) => n > 0).length, `${p.kind}, looks about`).toBeGreaterThan(1);
		}
	}, 30_000);

	it('tells them where the plant is, and never where a silent pilot is', () => {
		const run = last(pulled(beside(STREET, [scoutAt(world, { x: 60, z: 0 }, 0)])));
		// Two pilots, both out of sight, a long way apart: the Invid do the very same.
		const from = (x: number, z: number) =>
			play(placePilot(run, rules, at(x, z), 0), 40_000).map((s) => s.run.scouts);
		expect(from(0, -400)).toEqual(from(20, 420));
	}, 20_000);

	it('calls for about ten seconds', () => {
		const steps = pulled(beside(STREET));
		const on = last(steps);
		const cries = play(on, 12_000).filter((s) => crying(s.run.flowers, STREET, s.run.clock));
		expect(cries.length * STEP_MS).toBeGreaterThan(FLOWERS.callMs - 300);
		expect(cries.length * STEP_MS).toBeLessThan(FLOWERS.callMs);
	});

	it('is no place to stand: hugging the plant, from any side, one that is after you gets you', () => {
		const { x, z } = patches[STREET]!;
		for (const turn of [0, 1, 2, 3, 4, 5]) {
			const [s, c] = [Math.sin(turn), Math.cos(turn)];
			const run = placePilot(last(pulled(beside(STREET))), rules, at(x + s * 1.5, z + c * 1.5), 0);
			// Across the plant from them, and it has them, crying or not.
			const seen = scoutAt(world, { x: x - s * 8, z: z - c * 8 }, turn);
			const alert = { ...seen.alert, state: 'spotted' as const, at: run.foot!.position };
			const from = { ...run, scouts: [{ ...seen, alert }] };
			// Behind a stalk it may not see them until it goes to look round.
			expect(after(from, 30_000).death.mia, `${turn}, crying`).not.toBeNull();
			const quiet = { ...from, flowers: rules.flowers!.code.ripeFlowers(3) };
			expect(after(quiet, 9000).death.mia, `${turn}, quiet`).not.toBeNull();
		}
	});

	it('is the same run from the same seed and presses', () => {
		const once = () => pulled(beside(STREET, [scoutAt(world, { x: 60, z: 0 }, 0)]));
		expect(once()).toEqual(once());
	});
});

describe('pulled between waves (#3227)', () => {
	const waving = rulesFor('&at=yard&wave=lull');
	const lull = () => startRun(waving, { from: 'deck', speed: 0, stages: [] });

	it('ends the lull, and the wave that was coming anyway makes for the plant', () => {
		const quiet = lull();
		expect(quiet.waves).toMatchObject({ index: 0, phase: 'quiet' });
		const steps = pulled(beside(STREET, [], waving, quiet), waving);
		const torn = steps.find((s) => s.flowers)!;
		expect(torn.waves?.breach).toBe(1);
		expect(torn.run.waves).toMatchObject({ index: 1, phase: 'fighting' });
		expect(torn.run.scouts).toHaveLength(invidCount(1));
		// The same Invid, from the same side, as if Ready had been pressed there and then.
		const by = play(beside(STREET, [], waving, quiet), 50, hands({ ready: () => true }), waving);
		const called = by.find((s) => s.waves?.breach)!.run;
		expect(torn.run.scouts!.map((s) => s.position)).toEqual(called.scouts!.map((s) => s.position));
		expect(called.scouts!.every((s) => s.alert.state === 'unaware')).toBe(true);
		const p = patches[STREET]!;
		const near = torn.run.scouts!.map(() => Infinity);
		const far = torn.run.scouts!.map((s) => apart(s.position, p));
		expect(Math.min(...far)).toBeGreaterThan(INVID_WAVES.clear);
		// Every one gets to it, from out of the storm.
		for (const { run } of play(gone(torn.run, waving), 100_000, STAND, waving))
			run.scouts!.forEach((s, i) => (near[i] = Math.min(near[i]!, apart(s.position, p))));
		for (const d of near) expect(d).toBeLessThan(16);
	}, 30_000);

	it('brings nobody new while a wave is on', () => {
		const on = rulesFor('&at=yard&wave=3');
		const run = startRun(on, { from: 'deck', speed: 0, stages: [] });
		const steps = pulled(beside(STREET, run.scouts, on, run), on);
		expect(steps.some((s) => s.flowers)).toBe(true);
		expect(last(steps).scouts).toHaveLength(run.scouts!.length);
		expect(steps.some((s) => s.waves?.breach !== undefined)).toBe(false);
	});
});
