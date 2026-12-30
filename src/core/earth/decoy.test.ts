// The decoy (#2900), played through `stepRun`: a canister off the pilot's belt,
// the Use held to throw it, and the Invid that feel it.
import { describe, expect, it } from 'vitest';
import { carDistance } from '../drive/drive';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import {
	activeHold,
	heldBy,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunStep
} from '../run';
import { calling, DECOY } from './decoy';
import { FEEL } from './feel';
import { SCOUT, scoutAt, stepScout, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';

const { sim, world } = townOf(5);
const rules = buildCityRules(dataOf(5), code, { sim });
const STAND = hands();
const HOLD = hands({ exitHeld: () => true });
const TAP = hands({ exitTap: () => true });
const DROP = hands({ drop: () => true });
const RUN = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true }) });

function play(run: Run, ms: number, input: RunInput | ((t: number) => RunInput) = STAND) {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms / STEP_MS; t++) {
		steps.push(stepRun(run, typeof input === 'function' ? input(t) : input, rules));
		run = steps.at(-1)!.run;
		if (run.death.mia) break;
	}
	return steps;
}
const after = (...args: Parameters<typeof play>): Run => play(...args).at(-1)!.run;
/** The Use pressed, and held as long as a throw takes. */
const held = (run: Run) => after(after(run, STEP_MS, use), HOLDS.press, HOLD);
/** ...or let go early. */
const tapped = (run: Run) => after(after(after(run, STEP_MS, use), 100), STEP_MS, TAP);

/** The town with nobody in it but the pilot, at (x, z), a canister on them. */
const holding = (x: number, z: number, yaw = 0, pitch = 0): Run => {
	const run = placePilot(
		startRun(rules, { from: 'deck', speed: 0, stages: [] }),
		rules,
		at(x, z),
		yaw
	);
	return {
		...run,
		scouts: [],
		foot: { ...run.foot!, pitch },
		cells: { ...run.cells!, belt: 3, whole: 3 }
	};
};
const thrownIn = (run: Run) => run.cells!.thrown ?? [];
const beltOf = (run: Run) => run.cells!.belt;
const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
const EAST = Math.PI / 2;
/** Down the main street, clear of everything. */
const STREET = { x: -60, z: 0 };
/** The pilot on the street with a pod put down at their feet, and a canister on them. */
const podDown = (): Run => {
	const run = holding(STREET.x, STREET.z, EAST);
	return after({ ...run, cells: { ...run.cells!, pod: 8 } }, STEP_MS, DROP);
};
/** `run` once what was thrown lies still. */
const landed = (run: Run) => after(run, 5000);

describe('throwing a cell (#2900)', () => {
	it('takes a hold of the Use from the press; a tap never throws it', () => {
		const run = holding(STREET.x, STREET.z, EAST);
		expect(useOffer(run, rules)).toBe('throw');
		const tap = tapped(run);
		expect([beltOf(tap), thrownIn(tap)]).toEqual([3, []]);
		const pressed = after(run, STEP_MS, use);
		expect(activeHold(pressed, rules)?.action).toBe('throw');
		expect(activeHold(tap, rules)).toBeNull();
		const steps = play(pressed, HOLDS.press, HOLD);
		expect(steps.filter((s) => s.cells?.thrown)).toHaveLength(1);
		const done = steps.at(-1)!.run;
		expect(beltOf(done)).toBe(0);
		expect(thrownIn(done)).toHaveLength(1);
		// The hold goes on: there is nothing more to throw.
		expect(thrownIn(after(done, 1000, HOLD))).toHaveLength(1);
		// It is gone for good: not something lying there to pick up again.
		expect(done.hand!.dropped).toHaveLength(run.hand!.dropped.length);
	});

	it('never throws beside the Cyclone: there the hold fills the tank, and one a step short does nothing', () => {
		const beside = holding(bike.x, bike.z - 0.9);
		const filled = after(held(beside), 100, HOLD);
		expect(filled.tank!.level).toBeGreaterThan(beside.tank!.level);
		expect(thrownIn(after(filled, 1000, HOLD))).toEqual([]);
		for (const yaw of [0, EAST, Math.PI]) {
			const spot = { x: bike.x, z: bike.z - 3 };
			expect(carDistance(bike, spot.x, spot.z)).toBeGreaterThan(rules.drive!.tuning.reach);
			const short = held(holding(spot.x, spot.z, yaw));
			expect([beltOf(short), thrownIn(short)]).toEqual([3, []]);
		}
		// Nor with some other car nearer than it.
		const sedan = rules.drive!.cars.find((c) => c.cls !== 'cyclone')!;
		const cars = rules.drive!.cars.map((c) =>
			c === sedan ? { ...c, x: bike.x, z: bike.z - 4.6, heading: bike.heading } : c
		);
		const crowded = { ...rules, drive: { ...rules.drive!, cars } };
		let near = holding(bike.x, bike.z - 2.4, Math.PI);
		for (let t = 0; t < 40; t++) near = stepRun(near, t ? HOLD : use, crowded).run;
		expect([beltOf(near), thrownIn(near)]).toEqual([3, []]);
		// With no room in the tank, the press gets on, as ever.
		const full = { ...beside, tank: { ...beside.tank!, level: beside.tank!.max } };
		const riding = held(full);
		expect([riding.drive?.cls, thrownIn(riding)]).toEqual(['cyclone', []]);
		// Clear of it, the hold is the throw.
		expect(thrownIn(held(holding(bike.x, bike.z - bike.hd - 6, Math.PI)))).toHaveLength(1);
	});

	it('leaves the tap to what lies at the pilot’s feet, and the hold to the throw', () => {
		// A pod put down, and a canister on them.
		const run = podDown();
		expect(useOffer(run, rules)).toBe('pickThrow');
		const lying = run.hand!.dropped.at(-1)!;
		const swapped = tapped(run);
		expect(heldBy(swapped, rules)).toEqual({ kind: 'cell', pod: 8 });
		expect(thrownIn(swapped)).toEqual([]);
		// A chip's whole tap comes at once: pressed and let go in the one step.
		const chip = after(run, STEP_MS, hands({ exit: () => true, exitTap: () => true }));
		expect(heldBy(chip, rules)).toEqual({ kind: 'cell', pod: 8 });
		const thrown = held(run);
		expect(thrownIn(thrown)).toHaveLength(1);
		expect(thrown.hand!.dropped.at(-1)!.id).toBe(lying.id);
	});

	it('is a press of its own: not the one that picked a pod up, still down', () => {
		const down = podDown();
		const got = held({ ...down, cells: { ...down.cells!, belt: 0, whole: 0 } });
		expect(heldBy(got, rules)).toEqual({ kind: 'cell', pod: 8 });
		const on = after(got, 1000, HOLD);
		expect([heldBy(on, rules), thrownIn(on)]).toEqual([{ kind: 'cell', pod: 8 }, []]);
		// Nor does letting go of it put the pod down again.
		const go = after(on, STEP_MS, TAP);
		expect(go.hand!.dropped).toEqual(on.hand!.dropped);
		expect(thrownIn(held(go))).toHaveLength(1);
	});

	it('goes where the pilot looks, about as far as a person can throw', () => {
		const flies = (yaw: number, pitch: number) => {
			const [c] = thrownIn(landed(held(holding(STREET.x, STREET.z, yaw, pitch))));
			expect(c, 'thrown').toBeDefined();
			expect(c!.v).toBeUndefined();
			return { x: c!.at.x - STREET.x, y: c!.at.y, z: c!.at.z - STREET.z };
		};
		const level = flies(EAST, 0);
		expect(level.x).toBeGreaterThan(14);
		expect(level.x).toBeLessThan(30);
		expect(Math.abs(level.z)).toBeLessThan(1);
		expect(Math.abs(level.y)).toBeLessThan(0.3);
		expect(flies(-EAST, 0).x).toBeLessThan(-14);
		const up = flies(EAST, 0.4);
		expect(up.x).toBeGreaterThan(level.x);
		expect(up.x).toBeLessThan(35);
		expect(flies(EAST, -0.9).x).toBeLessThan(level.x / 2);
	});

	it('stops at a house’s wall, and goes in or out by a window that is broken', () => {
		const { lot } = sim.layout.buildings[0]!;
		// Aim at the solid wall near the corner, clear of windows.
		const z = lot.z0 + 0.8;
		const [c] = thrownIn(landed(held(holding(lot.x0 - 6, z, EAST))));
		expect(c, 'thrown').toBeDefined();
		expect(c!.at.x).toBeLessThan(lot.x0 + 0.5);
		const open = rules.windows!.all.find((p) => p.y < 2.2 && rules.brokenPanes!.includes(p.id))!;
		const [ox, oz] = open.out;
		const through = (side: 1 | -1) => {
			const from = { x: open.x + ox * 1.5 * side, z: open.z + oz * 1.5 * side };
			// Level at the glass's own middle, near enough: the arc has no room to rise.
			const run = holding(from.x, from.z, Math.atan2(-ox * side, -oz * side), -DECOY.loft);
			const [t] = thrownIn(landed(held(run)));
			return ((t!.at.x - open.x) * ox + (t!.at.z - open.z) * oz) * side;
		};
		expect(through(1), 'in').toBeLessThan(-0.3);
		expect(through(-1), 'out').toBeLessThan(-0.3);
	});
});

/** The pilot at (x, z), looking `yaw`, a cell calling at `spot`; `scouts` about. */
const baited = (x: number, z: number, spot: Vec3, scouts: readonly Scout[]): Run => {
	const run = holding(x, z);
	return {
		...run,
		scouts,
		cells: {
			...run.cells!,
			belt: 0,
			whole: 0,
			thrown: [{ id: 0, at: spot, before: spot, yaw: 0, thrownAt: run.clock, crackedAt: run.clock }]
		}
	};
};

describe('a cracked cell (#2900)', () => {
	it('calls from where it first strikes, for about ten seconds, and is spent', () => {
		const run = held(holding(STREET.x, STREET.z, EAST));
		const steps = play(run, 14_000);
		const clocks = steps.filter((s) => thrownIn(s.run).some((c) => calling(c, s.run.clock)));
		expect(clocks.length * STEP_MS).toBeGreaterThan(DECOY.callMs - 100);
		expect(clocks.length * STEP_MS).toBeLessThan(DECOY.callMs + 100);
		// Silent on its way there: nothing says where it was thrown from.
		const first = thrownIn(clocks[0]!.run)[0]!;
		expect(apart(first.at, run.foot!.position)).toBeGreaterThan(10);
		expect(steps.flatMap((s) => s.cells?.cracked ?? [])).toHaveLength(1);
		expect(clocks.at(-1)!.run.clock).toBeLessThan(steps.at(-1)!.run.clock);
	});

	it('draws an Invid that never saw it thrown, by its own sense, and leaves it looking round there', () => {
		// Round a corner from everything, its back to it, well inside an engine's reach.
		const scout = scoutAt(world, { x: 60, z: 0 }, EAST);
		const run = { ...held(holding(STREET.x, STREET.z, EAST)), scouts: [scout] };
		const steps = play(run, 20_000);
		const [cell] = thrownIn(steps.at(-1)!.run);
		expect(cell, 'thrown').toBeDefined();
		const spot = cell!.at;
		expect(steps.find((s) => s.run.scouts![0]!.alert.state === 'heard')).toBeDefined();
		const nearest = Math.min(...steps.map((s) => apart(s.run.scouts![0]!.position, spot)));
		expect(nearest).toBeLessThan(SCOUT.stand + 0.5);
		// Too far to feel, it does the very same as with nothing there at all.
		const far = scoutAt(world, { x: STREET.x + 40 + FEEL.engine, z: 0 }, EAST);
		let alone = far;
		for (const s of play({ ...run, scouts: [far] }, 3000)) {
			alone = stepScout(alone, null, rules.scouts!.world, STEP_MS).scout;
			expect(s.run.scouts![0]).toEqual(alone);
		}
	});

	it('takes one off the pilot’s heels, who gets away behind its back', () => {
		// It has seen them from across the street, and is coming.
		const start = holding(STREET.x, STREET.z, 0);
		const chaser = scoutAt(world, { x: STREET.x + 45, z: 0 }, -EAST);
		const chased = after({ ...start, scouts: [chaser] }, 500);
		expect(chased.scouts![0]!.alert.state).toBe('spotted');
		const from = chased.scouts![0]!.position;
		const spot = at(from.x + 15, 0);
		const lure = baited(STREET.x, STREET.z, spot, chased.scouts!);
		const steps = play({ ...lure, foot: { ...lure.foot!, yaw: -EAST } }, 6000, RUN);
		const end = steps.at(-1)!.run;
		expect(end.death.mia).toBeNull();
		expect(apart(end.scouts![0]!.position, spot)).toBeLessThan(SCOUT.stand + 0.5);
		expect(apart(end.scouts![0]!.position, end.foot!.position)).toBeGreaterThan(60);
	});

	it('does not fool one on top of the pilot, looking right at them', () => {
		const on = (gap: number) => {
			// It has them, and is `gap` off as the cell cracks open behind it.
			const seen = scoutAt(world, { x: STREET.x + gap, z: 0 }, -EAST);
			const { alert } = after({ ...holding(STREET.x, STREET.z), scouts: [seen] }, 500).scouts![0]!;
			expect(alert.state).toBe('spotted');
			const run = baited(STREET.x, STREET.z, at(STREET.x + gap + 20, 0), [{ ...seen, alert }]);
			return after(run, 8000);
		};
		expect(on(8).death.mia).not.toBeNull();
		// One with the street between them goes for it.
		expect(on(30).death.mia).toBeNull();
	});

	it('is felt for the nearer, beside a running engine', () => {
		const heads = (spot: Vec3) => {
			const run = baited(bike.x, bike.z - 0.9, spot, []);
			const on = after(run, STEP_MS, use);
			expect(on.drive?.cls).toBe('cyclone');
			const scout = scoutAt(world, { x: bike.x + 90, z: 0 }, EAST);
			return after({ ...on, scouts: [scout] }, STEP_MS).scouts![0]!.alert.at;
		};
		expect(heads(at(bike.x + 60, 0))).toEqual(at(bike.x + 60, 0));
		expect(heads(at(bike.x - 60, 0))!.x).toBeCloseTo(bike.x, 0);
	});

	it('is not one put down with G, which stays sealed and calls nobody', () => {
		const scout = scoutAt(world, { x: 60, z: 0 }, EAST);
		const run = { ...holding(STREET.x, STREET.z, EAST), scouts: [scout] };
		const state = (r: Run) => after(r, 3000).scouts![0]!.alert.state;
		const down = after({ ...run, cells: { ...run.cells!, pod: 8 } }, STEP_MS, DROP);
		expect([heldBy(down, rules), thrownIn(down)]).toEqual([null, []]);
		expect([state(down), state(held(run))]).toEqual(['unaware', 'heard']);
	});
});
