// Protoculture that comes to you (#3436), played through `stepRun`: canisters
// and droplets flying to the pilot or the tank, the hold that fills it, and
// what a dead Invid leaves.
import { describe, expect, it } from 'vitest';
import { groundTop } from '../city/ground';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { buildCityRules } from '../net/cityRules';
import { code, hands, use } from '../players/hands.checks';
import {
	activeHold,
	applyHit,
	driveOffer,
	heldBy,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunStep
} from '../run';
import { armoured, go } from './armourJump.checks';
import { CELLS } from './cells';
import { PICKUP } from './pickups';
import {
	beads,
	bike,
	canister,
	rules,
	sim,
	standing,
	STREET,
	total,
	withCells,
	world
} from './pickups.checks';
import { scoutAt } from './scout';
import { apart, at, dataOf } from './scout.checks';
import { invidCount } from './waveCounts';

const STAND = hands();
const HOLD = hands({ exitHeld: () => true });
const TAP = hands({ exitTap: () => true });
const GO = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, gas: true }) });
const FULL = PICKUP.cans * CELLS.cell;

function play(run: Run, ms: number, input: RunInput | ((ms: number) => RunInput) = STAND) {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		steps.push(stepRun(run, typeof input === 'function' ? input(t) : input, rules));
		run = steps.at(-1)!.run;
	}
	return steps;
}
const after = (...args: Parameters<typeof play>): Run => play(...args).at(-1)!.run;
/** The Use pressed, held past a tap, and let go `ms` after. */
const held = (ms: number) => (t: number) =>
	t === 0 ? use : t >= HOLDS.press && t < ms ? HOLD : STAND;
const tapped = (run: Run): RunStep => play(after(run, STEP_MS, use), STEP_MS, TAP)[0]!;

/** Beside the Cyclone, `belt` on them and `level` in it. */
const beside = (belt: number, level: number) => standing(bike.x, bike.z - 0.9, belt, level);
/** In the saddle, standing still on the main street, `level` in the tank. */
function riding(level: number, belt = 0): Run {
	const on = after(
		beside(belt, 5),
		STEP_MS,
		belt ? hands({ exit: () => true, exitTap: () => true }) : use
	);
	expect(on.drive?.cls).toBe('cyclone');
	return {
		...on,
		drive: { ...on.drive!, x: STREET.x, y: 0, z: STREET.z, vx: 0, vz: 0 },
		tank: { ...on.tank!, level }
	};
}
/** What riding burns in `ms`. */
const burnt = (ms: number) => (CELLS.tank * ms) / CELLS.rideMs;
const cansLying = (run: Run) => run.hand!.dropped.filter((d) => d.item.kind === 'cell');
const near = (run: Run, where: { x: number; z: number }, r = 6) =>
	cansLying(run).filter((d) => apart(d.at, where) < r);

describe('on foot (#3436)', () => {
	it('a canister near the pilot flies to them, with no press, and on to their belt', () => {
		const run = canister(standing(STREET.x, STREET.z), STREET.x + 1.8, STREET.z);
		const steps = play(run, 1000);
		expect(steps.some((s) => s.run.cells!.flying?.length)).toBe(true);
		const end = steps.at(-1)!.run;
		expect(end.cells!.belt).toBeCloseTo(CELLS.cell);
		expect(near(end, STREET)).toEqual([]);
		expect(steps.filter((s) => s.cells?.gathered)).toHaveLength(1);
		// It says so once as it leaves the ground (#3457), the flight before it arrives.
		const lifts = steps.filter((s) => s.cells?.lifted);
		expect(lifts).toHaveLength(1);
		expect(lifts[0]!.run.cells!.flying).toHaveLength(1);
		expect(steps.indexOf(lifts[0]!)).toBeLessThan(steps.findIndex((s) => s.cells?.gathered));
		// The hand is as empty as it was.
		expect(heldBy(end, rules)).toBeNull();
	});

	it('one further off lies where it is', () => {
		const run = canister(standing(STREET.x, STREET.z), STREET.x + PICKUP.foot + 1, STREET.z);
		expect(near(after(run, 1000), STREET)).toHaveLength(1);
		expect(play(run, 1000).some((s) => s.cells?.lifted)).toBe(false);
	});

	it('droplets leaving the ground are no canister lifting off (#3457)', () => {
		const steps = play(beads(standing(STREET.x, STREET.z), STREET.x + 1.5, STREET.z, 2, 0.1), 1000);
		expect(steps.some((s) => s.cells?.gathered?.beads)).toBe(true);
		expect(steps.some((s) => s.cells?.lifted)).toBe(false);
	});

	it('three are the most they carry: the fourth stays put and does not stir', () => {
		let run = standing(STREET.x, STREET.z);
		for (const x of [1, 1.4, -1, -1.4]) run = canister(run, STREET.x + x, STREET.z);
		const steps = play(run, 3000);
		const end = steps.at(-1)!.run;
		expect(end.cells!.belt).toBeCloseTo(FULL);
		expect(near(end, STREET)).toHaveLength(1);
		const [left] = near(end, STREET);
		expect(near(run, STREET).map((d) => d.at)).toContainEqual(left!.at);
		expect(steps.slice(60).some((s) => s.run.cells!.flying?.length)).toBe(false);
		expect(useOffer(end, rules)).toBe('throw');
	});

	it('droplets go into the same three, and none is picked up past them', () => {
		const run = beads(standing(STREET.x, STREET.z, FULL - 0.5), STREET.x + 1, STREET.z, 9, 1 / 9);
		const end = after(run, 2000);
		expect(end.cells!.belt).toBeLessThanOrEqual(FULL + 1e-9);
		expect(end.cells!.belt).toBeGreaterThan(FULL - 1 / 9 - 1e-6);
		expect(end.cells!.droplets).toHaveLength(5);
	});

	it('nothing comes through a wall', () => {
		const { lot } = sim.layout.buildings[0]!;
		const z = (lot.z0 + lot.z1) / 2;
		// Outside, right against it; the canister and the beads just inside.
		const out = standing(lot.x0 - 0.6, z);
		const run = beads(canister(out, lot.x0 + 0.7, z), lot.x0 + 0.9, z, 3, 1 / 9);
		expect(after(run, 1500).cells!.belt).toBe(0);
		// The same distance with nothing between, it comes.
		const open = beads(canister(standing(-60, 0), -58.7, 0), -58.5, 0, 3, 1 / 9);
		expect(after(open, 1500).cells!.belt).toBeCloseTo(CELLS.cell + 1 / 3);
	});
});

describe('riding (#3436)', () => {
	it('canisters and droplets go straight into the tank, from further off, and the belt is left alone', () => {
		const run = beads(
			canister(riding(2, 3), STREET.x + 3.2, STREET.z),
			STREET.x - 3,
			STREET.z,
			3,
			1 / 9
		);
		const end = after(run, 1000);
		expect(end.tank!.level).toBeCloseTo(2 + CELLS.cell + 1 / 3 - burnt(1000), 1);
		expect(end.cells!.belt).toBe(3);
		expect(near(end, STREET)).toEqual([]);
	});

	it('with the tank full, they stay on the ground', () => {
		const run = beads(
			canister(riding(CELLS.tank), STREET.x + 2, STREET.z),
			STREET.x - 2,
			STREET.z,
			3,
			1 / 3
		);
		const end = after(run, 1000);
		expect(near(end, STREET)).toHaveLength(1);
		expect(end.cells!.droplets).toHaveLength(3);
	});

	it('takes them on the move, at speed', () => {
		const from = riding(5);
		const run = beads(canister(from, STREET.x + 30, STREET.z), STREET.x + 45, STREET.z, 3, 1 / 9);
		const fast = { ...run, drive: { ...run.drive!, heading: Math.PI / 2, vx: 20, vz: 0 } };
		const end = after(fast, 3000, GO);
		expect(end.drive!.x).toBeGreaterThan(STREET.x + 50);
		expect([near(end, { x: STREET.x + 30, z: 0 }), end.cells!.droplets ?? []]).toEqual([[], []]);
		expect(end.tank!.level).toBeCloseTo(5 + CELLS.cell + 1 / 3 - burnt(3000), 1);
	});

	it('dry but still rolling, what it picks up starts the engine; one droplet alone does not', () => {
		const dry = after({ ...riding(1e-4), drive: { ...riding(1).drive!, vx: 15 } }, STEP_MS);
		expect(dry.drive?.dry).toBe(true);
		const { x, z } = dry.drive!;
		const one = play(beads(dry, x + 1, z, 1, 1 / 9), 500);
		expect(one.every((s) => s.run.drive?.dry)).toBe(true);
		expect(one.at(-1)!.run.tank!.level).toBeCloseTo(1 / 9);
		const all = play(beads(dry, x + 1, z, 3, 1 / 9), 500);
		expect(all.at(-1)!.run.drive?.dry).toBeUndefined();
		expect(
			all.filter((s, k) => k && !!s.run.drive?.dry !== !!all[k - 1]!.run.drive?.dry)
		).toHaveLength(1);
		expect(after(canister(dry, x + 2, z), 500).drive?.dry).toBeUndefined();
	});
});

describe('filling the tank (#3436)', () => {
	it('beside the Cyclone a press gets on, once it is let go, and pours nothing', () => {
		const run = beside(6, 3);
		expect([useOffer(run, rules), driveOffer(run, rules)]).toEqual(['fill', 'in']);
		const pressed = after(run, STEP_MS, use);
		expect(pressed.drive ?? null).toBeNull();
		const on = tapped(run).run;
		expect(on.drive?.cls).toBe('cyclone');
		expect(on.cells!.belt).toBe(6);
		// A touch chip's tap comes whole.
		const chip = after(run, STEP_MS, hands({ exit: () => true, exitTap: () => true }));
		expect(chip.drive?.cls).toBe('cyclone');
	});

	it('with nothing to pour, or no room for it, the press gets on at once', () => {
		for (const run of [beside(0, 3), beside(6, CELLS.tank)]) {
			expect(useOffer(run, rules)).toBeNull();
			expect(after(run, STEP_MS, use).drive?.cls).toBe('cyclone');
		}
	});

	it('a hold pours one canister after another, about half a second each, with a ring', () => {
		const steps = play(beside(6, 1), 2500, held(Infinity));
		const done = steps.flatMap((s, k) => (s.cells?.filled ? [k * STEP_MS - HOLDS.press] : []));
		expect(done).toHaveLength(2);
		expect(Math.abs(done[0]! - 500)).toBeLessThan(60);
		expect(Math.abs(done[1]! - 1000)).toBeLessThan(60);
		const end = steps.at(-1)!.run;
		expect([end.tank!.level, end.cells!.belt].map((n) => +n.toFixed(6))).toEqual([7, 0]);
		expect(end.drive ?? null).toBeNull();
		const rings = steps.map((s) => activeHold(s.run, rules)).filter((h) => h?.heldMs);
		expect(new Set(rings.map((h) => h!.action))).toEqual(new Set(['fill']));
		expect(rings.length).toBeGreaterThan(40);
	});

	it('a chip held on touch, which never says it was pressed, pours too', () => {
		expect(after(beside(3, 1), 700, HOLD).tank!.level).toBeCloseTo(4);
	});

	it('let go halfway, what is poured is in and the rest is still on them', () => {
		const end = after(beside(6, 1), 1500, held(HOLDS.press + 700));
		expect(end.tank!.level).toBeGreaterThan(4.5);
		expect(end.tank!.level).toBeLessThan(5.8);
		expect(end.tank!.level + end.cells!.belt).toBeCloseTo(7);
		expect(end.cells!.pourMs).toBeUndefined();
	});

	it('stops with the tank full, and what does not fit stays on them', () => {
		const end = after(beside(FULL, 5), 4000, held(Infinity));
		expect(end.tank!.level).toBeCloseTo(CELLS.tank);
		expect(end.cells!.belt).toBeCloseTo(FULL - 5);
		// The hold goes on: it neither gets on nor throws.
		expect([end.drive ?? null, end.cells!.thrown]).toEqual([null, undefined]);
	});

	it('empty, it takes no rider: the press knocks, and the hold is still on offer', () => {
		const run = beside(3, 0);
		expect([useOffer(run, rules), driveOffer(run, rules)]).toEqual(['fill', null]);
		const step = tapped(run);
		expect([step.cells?.refused, step.run.drive ?? null]).toEqual(['empty', null]);
		expect(play(run, 1000, held(Infinity)).some((s) => s.cells?.refused)).toBe(false);
	});

	it('put off a dry one, the first tap after it has some gets back on', () => {
		const off = after({ ...riding(1e-4), scouts: [] }, 500);
		expect(off.drive ?? null).toBeNull();
		const some = { ...withCells(off, { belt: 3, whole: 3 }), tank: { ...off.tank!, level: 1 } };
		expect(tapped(some).run.drive?.cls).toBe('cyclone');
	});

	it('the press that got off, still down, does not begin to pour', () => {
		const end = after(riding(3, 6), 1500, held(Infinity));
		expect(end.drive ?? null).toBeNull();
		expect(end.cells!.belt).toBe(6);
		// Let go, and held again, it does.
		expect(after(after(end, 100), 600, held(Infinity)).cells!.belt).toBeLessThan(6);
	});

	it('pours a pod in hand first, keeping what does not fit', () => {
		const run = withCells(beside(3, 5), { pod: 8 });
		const half = after(run, 1000, held(Infinity));
		expect(half.cells!.belt).toBe(3);
		const end = after(run, 4000, held(Infinity));
		expect(end.tank!.level).toBeCloseTo(CELLS.tank);
		expect(heldBy(end, rules)).toEqual({ kind: 'cell', pod: expect.closeTo(3) });
	});
});

describe('nothing is wasted (#3436)', () => {
	/** The most `total` is off by over `steps`, but for what riding burns. */
	const lost = (run: Run, steps: readonly RunStep[]) => {
		let burn = 0;
		return Math.max(
			...steps.map((s) => {
				if (s.run.drive && !s.run.drive.dry) burn += burnt(STEP_MS);
				return Math.abs(total(run) - burn - total(s.run));
			})
		);
	};
	const { x, z } = STREET;
	it.each([
		['a canister on foot', () => canister(standing(x, z), x + 1, z), STAND],
		[
			'one that only part fits, on foot',
			() => canister(standing(x, z, FULL - 1.5), x + 1, z),
			STAND
		],
		['droplets on foot', () => beads(standing(x, z, 2), x + 1, z, 9, 1 / 9), STAND],
		['a canister riding', () => canister(riding(3), x + 2, z), STAND],
		['one that only part fits, riding', () => canister(riding(CELLS.tank - 1.5), x + 2, z), STAND],
		['droplets riding', () => beads(riding(3), x + 2, z, 9, 1 / 9), STAND],
		['a pour', () => beside(7.3, 1), held(Infinity)],
		['a pour let go', () => beside(7.3, 1), held(HOLDS.press + 800)],
		['a pour into little room', () => beside(7.3, 8.2), held(Infinity)],
		['a pod', () => withCells(beside(2, 4), { pod: 8 }), held(Infinity)]
	] as const)('%s', (_, from, input) => {
		const run = from();
		const steps = play(run, 3000, input);
		// It moved, and none of it went anywhere else.
		expect(steps.at(-1)!.run.cells).not.toEqual(run.cells);
		expect(lost(run, steps)).toBeLessThan(0.01);
	});

	it('leaves what did not fit as droplets where the pilot stands', () => {
		const end = after(canister(standing(x, z, FULL - 1), x + 1, z), 1000);
		expect(end.cells!.belt).toBeCloseTo(FULL);
		const left = end.cells!.droplets ?? [];
		expect(left.reduce((n, d) => n + d.ticks, 0)).toBeCloseTo(CELLS.cell - 1);
		for (const d of left) expect(apart(d.at, STREET)).toBeLessThan(2);
	});

	/** In armour on the main street, room for a tick and a half in the tank. */
	const inArmour = (): Run => {
		const run = armoured(rules, x, z, Math.PI / 2);
		const tank = { ...run.tank!, level: CELLS.tank - 1.5 };
		return { ...withCells(run, { nextMs: 1e9 }), tank };
	};
	it.each([
		['on foot', () => standing(x, z, FULL - 2), 0, 0.5],
		['in armour', inArmour, 0, 2.5],
		['in armour, eight ticks up', inArmour, 8, 5]
	] as const)(
		'jumping as it comes, what did not fit falls to the street (#3546): %s',
		(_, from, early, high) => {
			/** The step it arrives on, and the beads it leaves. */
			const leaves = (run: Run, input: Parameters<typeof play>[2]) => {
				const steps = play(canister(run, x + 2.4, z), 3000, input);
				const came = steps.find((s) => s.cells?.gathered)!.run;
				return { came, left: came.cells!.droplets ?? [] };
			};
			const height = ({ drive, foot }: Run) => (drive ?? foot!.position).y;
			const stood = leaves(from(), STAND);
			expect(height(stood.came)).toBeLessThan(0.3);
			const jumpHold = go({ jump: true, up: true });
			const hold = go({ up: true });
			const up = early ? after(from(), early * STEP_MS, (t) => (t ? hold : jumpHold)) : from();
			const { came, left } = leaves(
				up,
				early ? (t) => (t < 600 ? hold : STAND) : (t) => (t ? (t < 600 ? hold : STAND) : jumpHold)
			);
			expect(height(came)).toBeGreaterThan(high);
			expect(left.length).toBeGreaterThan(0);
			expect(left).toHaveLength(stood.left.length);
			for (const d of left) {
				expect(d.at.y).toBeCloseTo(groundTop(sim.layout, d.at.x, d.at.z), 1);
				expect(apart(d.at, came.foot!.position)).toBeLessThan(2);
				// Out of the pilot, up there, for the eye.
				expect(d.from.y).toBeGreaterThan(high);
			}
		}
	);

	it('a droplet a wall stops in mid-air falls to the street too (#3546)', () => {
		const { lot } = sim.layout.buildings[0]!;
		const mid = (lot.z0 + lot.z1) / 2;
		const spot = at(lot.x0 - 1.5, mid, 3);
		const run = standing(lot.x0 + 0.7, mid);
		const bead = { from: spot, at: spot, before: spot, ticks: 1 / 9, since: run.clock };
		const end = after(withCells(run, { flying: [{ ...bead, downAt: run.clock }] }), 500);
		expect(end.cells!.flying).toBeUndefined();
		const [d] = end.cells!.droplets!;
		expect(d!.at.y).toBeCloseTo(groundTop(sim.layout, spot.x, spot.z), 1);
	});
});

/** `run` with Scouts dead at `spots` as of this step. */
const killed = (run: Run, spots: readonly Vec3[]): Run => ({
	...run,
	scouts: spots.map((p, k) => {
		const s = scoutAt(world, p, 0, k + 1);
		return { ...s, position: { ...s.position, y: p.y }, health: { ...s.health, left: 0 } };
	})
});

describe('what an Invid leaves (#3436)', () => {
	it('each Scout leaves three small droplets by where it fell, once', () => {
		const run = killed(standing(0, -400), [at(-60, 0), at(-30, 0)]);
		const end = after(run, 3000);
		const left = end.cells!.droplets ?? [];
		expect(left).toHaveLength(6);
		expect(left.reduce((n, d) => n + d.ticks, 0)).toBeCloseTo(2 / 3);
		for (const d of left) {
			// Out from under the wreck, and no further.
			const off = Math.min(apart(d.at, at(-60, 0)), apart(d.at, at(-30, 0)));
			expect(off).toBeGreaterThan(2);
			expect(off).toBeLessThan(3.5);
		}
	});

	it('the same whatever it was: a mine, a shot, or in the pile of a house', () => {
		const far = standing(-420, -300);
		const scout = scoutAt(world, STREET, 0);
		const worth = (steps: readonly RunStep[]) => {
			expect(steps.flatMap((s) => s.scouts?.down ?? []).length, 'down').toBe(1);
			const drops = steps.at(-1)!.run.cells!.droplets ?? [];
			return [drops.length, +drops.reduce((n, d) => n + d.ticks, 0).toFixed(6)];
		};
		const mine = { id: 0, at: at(STREET.x, STREET.z), yaw: 0, setAt: far.clock - 60_000 };
		const mined = { ...far, scouts: [scout], mines: { ...far.mines!, set: [mine] } };
		const hit = { victim: { kind: 'scout' as const, id: scout.id }, damage: 1000 };
		const shot = applyHit({ ...far, scouts: [scout] }, hit, rules).run;
		// One dead in the pile of a house that has come down.
		const { lot } = sim.layout.buildings[0]!;
		const falls = buildCityRules(dataOf(5, '&shotruin=0:falling'), code, { sim });
		let run = standing(-420, -300, 0, 3.5, falls);
		for (let t = 0; t < 60 * 12; t++) run = stepRun(run, STAND, falls).run;
		expect(falls.ruins!.fallen(0)).toBe(true);
		run = killed(run, [at((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2)]);
		const fell: RunStep[] = [];
		for (let t = 0; t < 30; t++) fell.push(stepRun(fell.at(-1)?.run ?? run, STAND, falls));
		for (const [how, steps] of [
			['mine', play(mined, 3000)],
			['shot', play(shot, 500)],
			['house', fell]
		] as const)
			expect(worth(steps), how).toEqual([3, 0.333333]);
		for (const { at: d } of fell.at(-1)!.run.cells!.droplets!)
			expect(d.x > lot.x0 && d.x < lot.x1 && d.z > lot.z0 && d.z < lot.z1).toBe(false);
	});

	it('the biggest wave’s come to less than two canisters', () => {
		const most = Math.max(...Array.from({ length: 60 }, (_, k) => invidCount(k)));
		const spots = Array.from({ length: most }, (_, k) => at(-90 + 5 * k, 0));
		const left = after(killed(standing(0, -400), spots), 500).cells!.droplets ?? [];
		expect(left).toHaveLength(3 * most);
		expect(left.reduce((n, d) => n + d.ticks, 0)).toBeLessThan(2 * CELLS.cell);
	});

	it('killed on a roof, in the air or under a house, it leaves them on the ground outside', () => {
		const { lot, parts } = sim.layout.buildings[0]!;
		const [x, z] = [(lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2];
		const top = Math.max(...parts.map((p) => p.y1));
		for (const spot of [at(x, z, top), at(x, z, 0), at(-60, 0, 14)]) {
			const left = after(killed(standing(0, -400), [spot]), 200).cells!.droplets ?? [];
			expect(left).toHaveLength(3);
			for (const { at: d } of left) {
				expect(d.y).toBeLessThan(1);
				const inside = sim.layout.buildings.some(
					({ lot: l }) => d.x > l.x0 && d.x < l.x1 && d.z > l.z0 && d.z < l.z1
				);
				expect(inside, `${d.x}, ${d.z}`).toBe(false);
			}
		}
	});

	it('they last ninety seconds, and are gone', () => {
		const run = after(killed(standing(0, -400), [at(-60, 0)]), 100);
		const by = (ms: number) => after({ ...run, clock: run.clock + ms }, STEP_MS).cells!.droplets;
		expect(by(89_000)).toHaveLength(3);
		expect(by(90_500) ?? []).toEqual([]);
	});

	it('they do not hold up the town’s next canister', () => {
		const run = beads(standing(0, -400), -60, 0, 40, 1 / 9);
		const due = withCells(run, { nextMs: STEP_MS });
		expect(cansLying(after(due, 50))).toHaveLength(cansLying(run).length + 1);
	});

	it('no Invid turns toward one', () => {
		const scout = scoutAt(world, { x: 60, z: 0 }, Math.PI / 2);
		const run = { ...standing(0, -400), scouts: [scout] };
		const some = beads(run, 40, 0, 48, 1 / 9);
		expect(some.cells!.droplets).toHaveLength(48);
		const [a, b] = [run, some].map((r) => play(r, 3000).map((s) => s.run.scouts));
		expect(b).toEqual(a);
	});

	it('they never mend the Cyclone, ridden over or poured from the belt', () => {
		const hurt = (run: Run): Run => ({
			...run,
			cars: run.cars!.map((c) => (c.id === bike.id ? { ...c, health: c.health - 1 } : c))
		});
		const healthOf = (run: Run) =>
			run.drive?.health ?? run.cars!.find((c) => c.id === bike.id)!.health;
		const belt = hurt(withCells(beside(4, 1), { whole: 0 }));
		const poured = after(belt, 3000, held(Infinity));
		expect(poured.tank!.level).toBeCloseTo(5);
		expect(healthOf(poured)).toBe(healthOf(belt));
		const on = riding(2);
		const ridden = { ...on, drive: { ...on.drive!, health: on.drive!.health - 1 } };
		const end = after(beads(ridden, STREET.x + 1, STREET.z, 9, 1 / 3), 1500);
		expect(end.tank!.level).toBeGreaterThan(4);
		expect(healthOf(end)).toBe(healthOf(ridden));
	});
});

describe('the decoy, off the belt (#3436)', () => {
	const open = (belt: number) => standing(STREET.x, STREET.z, belt);
	const thrown = (run: Run) => after(run, 700, held(Infinity));

	it('a hold away from everything throws one full canister, and it never flies back', () => {
		const end = after(thrown(open(7)), 12_000);
		expect(end.cells!.thrown).toHaveLength(1);
		expect(end.cells!.belt).toBeCloseTo(4);
		const by = placePilot(end, rules, end.cells!.thrown![0]!.at, 0);
		expect(after(by, 1000).cells!.belt).toBeCloseTo(4);
	});

	it('with no full one on them, there is nothing to throw', () => {
		expect(useOffer(open(2.5), rules)).toBeNull();
		expect(thrown(open(2.5)).cells!.thrown).toBeUndefined();
	});

	it('wants a free hand: a mine in it is planted instead', () => {
		const run = { ...open(6), mines: { ...open(6).mines!, held: true } };
		expect(useOffer(run, rules)).toBe('mine');
		const end = thrown(run);
		expect([end.cells!.thrown, end.cells!.belt, end.mines!.set.length]).toEqual([undefined, 6, 1]);
	});

	it('never beside a ripe Flower of Life, faced or not', () => {
		const patch = rules.flowers!.at[0]!;
		for (const yaw of [0, Math.PI]) {
			const run = standing(patch.x, patch.z - 2, 6);
			const end = after({ ...run, foot: { ...run.foot!, yaw } }, 700, held(Infinity));
			expect([end.cells!.thrown, end.cells!.belt]).toEqual([undefined, 6]);
		}
		// Faced, the hold is the pull's, canisters on them or not.
		expect(useOffer(standing(patch.x, patch.z - 2, 6), rules)).toBe('pull');
	});
});
