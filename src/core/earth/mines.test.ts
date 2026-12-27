// Proximity mines in the Earth town (#2901), planted and walked onto as the game
// plays them: the pilot's hands through `stepRun`.
import { describe, expect, it } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { groundTop } from '../city/ground';
import { hitMany } from '../combat/damage';
import { heldBy, mineNow, stepRun, useOffer, activeHold } from '../run';
import type { Run, RunInput, RunRules, RunStep } from '../run';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { stepEvents } from '../players/events';
import { calm, code, hands, use } from '../players/stepWorld.checks';
import { townLayout, townSpawn } from './town';
import { MINE, mineSpots, type Mine } from './mines';
import { scoutAt, scoutUp, startScouts } from './scout';
import { apart, dataOf, townOf } from './scout.checks';

const { sim, world } = townOf(5);
// With the captures' two lying at the start: a played run buys its own at a truck (#2903).
const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `&shotmines=on${more}`), code, { sim });
const rules = rulesFor();
/** A run of the town with nobody in it but the pilot. */
function begin(r = rules): Run {
	const run = startRun(r, { from: 'deck', speed: 0, stages: [] });
	expect(run.mines, 'the town has mines').toBeDefined();
	return { ...run, scouts: [] };
}
/** The mines lying about unset: the town's cells (#2897) lie there too. */
const lyingIn = (run: Run) => run.hand!.dropped.filter((d) => d.item.kind === 'mine');
const STAND = hands();
const HOLD = hands({ exitHeld: () => true });
const DROP = hands({ drop: () => true });
const FORWARD = hands({
	foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, gas: true })
});

function play(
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
const after = (...args: Parameters<typeof play>): Run => play(...args).at(-1)!.run;
const blew = (steps: readonly RunStep[]) => steps.flatMap((s) => s.mines?.blew ?? []);

/** The pilot at (x, z) with a mine in hand. */
const holding = (x: number, z: number, yaw = 0, run = begin()): Run => {
	const at = placePilot(run, rules, { x, y: 0, z }, yaw);
	return { ...at, mines: { ...at.mines!, held: true } };
};
/** `run` with mines planted at `spots`, long enough ago to be armed unless `ago` says. */
const planted = (run: Run, spots: readonly Vec3[], ago: number = MINE.armMs): Run => ({
	...run,
	mines: {
		held: false,
		set: spots.map((at, id): Mine => ({ id, at, yaw: 0, setAt: run.clock - ago })),
		next: spots.length
	}
});
const at = (x: number, z: number, y = 0): Vec3 => ({ x, y, z });
/** The pilot far out on the sand, in nobody's way. */
const FAR = at(-420, -300);
const away = (run = begin()) => placePilot(run, rules, FAR, 0);

describe('a mine in the hand (#2901)', () => {
	it('starts as two lying a few steps from the pilot, clear of everything', () => {
		for (const seed of [1, 2, 5, 9, 42]) {
			const { sim } = townOf(seed);
			const r = buildCityRules(dataOf(seed, '&shotmines=on'), code, { sim });
			const run = begin(r);
			const lying = lyingIn(run);
			expect(lying.map((d) => d.at)).toEqual(mineSpots(townSpawn()));
			for (const { at } of lying) {
				expect(apart(at, run.foot!.position)).toBeLessThan(6);
				expect(at.y).toBeCloseTo(groundTop(townLayout(seed), at.x, at.z));
				const near = r
					.foot!.world.near(at.x, at.z, 0.4, at.y + 0.1, at.y + 1)
					.filter((b) => b.center.y + b.half.y > at.y + 0.1);
				expect(near, `seed ${seed}`).toEqual([]);
				const { x, z } = r.drive!.cars.find((c) => c.cls === 'cyclone')!;
				expect(apart(at, { x, z })).toBeGreaterThan(2);
			}
			// Left lying, they are there for good.
			expect(lyingIn(after(run, 1000, STAND, r))).toEqual(lying);
		}
	});

	it('is picked up with the Use, one at a time: a second swaps, and G puts it down unset', () => {
		const run = begin();
		const [first, second] = lyingIn(run);
		const beside = (r: Run, p: Vec3) => placePilot(r, rules, { ...p, z: p.z - 0.6 }, 0);
		const one = after(beside(run, first!.at), STEP_MS, use);
		expect(heldBy(one, rules)).toEqual({ kind: 'mine' });
		expect(lyingIn(one)).toEqual([second]);
		const two = after(beside(one, second!.at), STEP_MS, use);
		expect(two.mines).toMatchObject({ held: true, set: [] });
		expect(lyingIn(two)).toHaveLength(1);
		const down = after(two, STEP_MS, DROP);
		expect(down.mines).toEqual({ held: false, set: [], next: 0 });
		expect(lyingIn(down)).toHaveLength(2);
		// Not set: an Invid walks right over it.
		const lies = lyingIn(down)[1]!.at;
		const over: Run = { ...away(down), scouts: [scoutAt(world, lies, 0)] };
		expect(blew(play(over, 2000))).toEqual([]);
	});

	it('is planted by a short hold, a step ahead, and by nothing shorter', () => {
		const run = holding(-60, 0, Math.PI / 2);
		expect(mineNow(run, rules)).toBe(true);
		expect(useOffer(run, rules)).toBe('mine');
		const tapped = play(run, 1000, (t) =>
			t === 0 ? use : t === 6 ? hands({ exitTap: () => true }) : STAND
		);
		expect(tapped.at(-1)!.run.mines).toEqual(run.mines);
		const pressed = stepRun(run, use, rules).run;
		expect(activeHold(pressed, rules)?.action).toBe('mine');
		const steps = play(pressed, HOLDS.mine, HOLD);
		const done = steps.at(-1)!.run;
		expect(steps.filter((s) => s.mines?.planted)).toHaveLength(1);
		expect(done.mines).toMatchObject({ held: false, set: [{ id: 0 }] });
		expect(done.mines!.pressed).toBeUndefined();
		const [mine] = done.mines!.set;
		expect(mine!.at.x).toBeCloseTo(-60 + MINE.ahead, 1);
		// Crouched over it a moment, then up.
		expect(after(done, 200).foot!.crouch ?? 0).toBeGreaterThan(0.9);
		expect(after(done, 1500).foot!.crouch ?? 0).toBeLessThan(0.05);
		// One hold plants one, and the hand is empty after it.
		expect(after(done, 1000, HOLD).mines!.set).toHaveLength(1);
		expect(heldBy(done, rules)).toBeNull();
	});

	it('leaves the press to the Cyclone beside it, and to a mine at the pilot’s feet', () => {
		const run = begin();
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const beside = holding(bike.x, bike.z - 0.9);
		expect(useOffer(beside, rules)).toBeNull();
		expect(after(beside, STEP_MS, use).drive?.cls).toBe('cyclone');
		const [lying] = lyingIn(run);
		expect(useOffer(holding(lying!.at.x, lying!.at.z - 0.6), rules)).toBe('pick');
	});

	it('says whose doing each part is', () => {
		const run = holding(-60, 0);
		const told = (was: Run, step: RunStep) =>
			stepEvents('ada', was, step, rules).filter((e) => e.kind === 'mines');
		const steps = play(stepRun(run, use, rules).run, HOLDS.mine, HOLD);
		const k = steps.findIndex((s) => s.mines);
		expect(told(steps[k - 1]?.run ?? run, steps[k]!)).toMatchObject([{ who: { player: 'ada' } }]);
		const set = { ...planted(away(), [at(-60, 0)]), scouts: [scoutAt(world, at(-60, 0), 0)] };
		const [gone] = play(set, STEP_MS);
		expect(told(set, gone!)).toMatchObject([{ who: null, at: at(-60, 0, MINE.up) }]);
	});
});

describe('a mine in the ground (#2901)', () => {
	it('takes a second to arm', () => {
		const run: Run = {
			...planted(away(), [at(-60, 0)], 0),
			scouts: [{ ...scoutAt(world, at(-60, 0), 0) }]
		};
		// Held where it stands.
		let now = run;
		let ms = 0;
		for (; !now.mines || now.mines.set.length; ms += STEP_MS)
			now = { ...stepRun({ ...now, scouts: run.scouts! }, STAND, rules).run };
		expect(ms).toBeGreaterThan(MINE.armMs - 2 * STEP_MS);
		expect(ms).toBeLessThan(MINE.armMs + 2 * STEP_MS);
	});

	it('kills the Invid Scout that the pilot leads over it down the street', () => {
		// The Scout well behind, the mine between them, the pilot running.
		const start = placePilot(begin(), rules, at(-60, 0), Math.PI / 2);
		const run: Run = {
			...planted(start, [at(-58, 0)]),
			scouts: [scoutAt(world, at(-95, 0), Math.PI / 2)]
		};
		const steps = play(run, 6000, FORWARD);
		expect(blew(steps)).toHaveLength(1);
		const end = steps.at(-1)!.run;
		expect(scoutUp(end.scouts![0]!)).toBe(false);
		expect(end.death.mia).toBeNull();
		expect(steps.filter((s) => s.scouts?.down)).toHaveLength(1);
	});

	it('kills one that comes to a doorway after a pilot inside', () => {
		const doors = sim.layout.buildings
			.flatMap((_, house) => streetDoorsOf(sim.layout, house).map((door) => ({ house, door })))
			.filter(({ door }) => door.street && door.y0 < 1);
		expect(doors.length).toBeGreaterThan(12);
		const empty = away();
		// On the sill, and up to a step inside, as the hand puts one down.
		const silent = doors.flatMap(({ house, door }) =>
			[0.1, 0.6, 0.9].flatMap((deep) => {
				const [ox, oz] = door.out;
				const mid = { x: (door.a[0] + door.b[0]) / 2, z: (door.a[1] + door.b[1]) / 2 };
				const inDoor = at(mid.x - ox * deep, mid.z - oz * deep, door.y0);
				// It goes to the door: it was shot from there.
				const s = scoutAt(world, { x: mid.x + ox * 9, z: mid.z + oz * 9 }, 0);
				const going = { ...s, alert: { ...s.alert, state: 'heard' as const, at: inDoor } };
				const steps = play({ ...planted(empty, [inDoor]), scouts: [going] }, 3000);
				const killed = blew(steps).length === 1 && !scoutUp(steps.at(-1)!.run.scouts![0]!);
				return killed ? [] : [`house ${house}, ${deep} m in`];
			})
		);
		expect(silent).toEqual([]);
	}, 20_000);

	it('hurts an Invid less the further off it is, and one too far not at all', () => {
		const run = { ...planted(away(), [at(-60, 0)]) };
		const near = scoutAt(world, at(-60, 0), 0, 1);
		const mid = scoutAt(world, at(-53, 0), 0, 2);
		const far = scoutAt(world, at(-45, 0), 0, 3);
		const [step] = play({ ...run, scouts: [near, mid, far] }, STEP_MS);
		const [a, b, c] = step!.run.scouts!.map((s) => s.health.left);
		expect(a).toBe(0);
		expect(b).toBeGreaterThan(0);
		expect(b).toBeLessThan(mid.health.max);
		expect(c).toBe(far.health.max);
		// Only a hit: nothing tells the one still up where the pilot is.
		expect(step!.run.scouts![1]!.alert.state).toBe('unaware');
		expect(hitMany(near.health, 1, MINE.damage).events).toEqual(['killed']);
	});

	it('is set off by neither the pilot nor the Cyclone', () => {
		const on = planted(placePilot(begin(), rules, at(-60, 0), 0), [at(-60, 0)]);
		expect(blew(play(on, 1500))).toEqual([]);
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const riding = after(placePilot(begin(), rules, at(bike.x, bike.z - 0.9), 0), STEP_MS, use);
		expect(riding.drive?.cls).toBe('cyclone');
		const over = planted(riding, [at(bike.x + 5, bike.z)]);
		const steps = play(over, 1500, FORWARD);
		expect(steps.at(-1)!.run.drive!.x).toBeGreaterThan(bike.x + 10);
		expect(blew(steps)).toEqual([]);
	});
});

/** A mine at (-60, 0) going off now, by a Scout standing on it, with `run` as it is. */
const goesOff = (run: Run, spot = at(-60, 0)): Run => ({
	...planted(run, [spot]),
	scouts: [scoutAt(world, spot, 0)]
});

describe('a mine’s blast (#2901)', () => {
	it('kills a pilot close to it, not one across the street or behind a wall', () => {
		const pilotAt = (x: number, z: number) => placePilot(begin(), rules, at(x, z), 0);
		const died = (run: Run, spot?: Vec3) => {
			const [step] = play(goesOff(run, spot), STEP_MS);
			expect(blew([step!])).toHaveLength(1);
			expect(!!step!.death?.mia).toBe(!!step!.run.death.mia);
			return step!.run.death.mia;
		};
		expect(died(pilotAt(-60, 4))).toMatchObject({ afoot: true, from: at(-60, 0, MINE.up) });
		expect(died(pilotAt(-60 - MINE.pilot - 1.5, 0))).toBeNull();
		// A wall between them: the pilot just inside the house, the mine just outside.
		const { lot } = sim.layout.buildings[0]!;
		const z = lot.z0 + 3;
		expect(died(pilotAt(lot.x0 + 1.2, z), at(lot.x0 - 2.6, z))).toBeNull();
	});

	it('takes the rider of the Cyclone, who sits in the open', () => {
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const riding = after(placePilot(begin(), rules, at(bike.x, bike.z - 0.9), 0), STEP_MS, use);
		const [step] = play(goesOff(riding, at(bike.x + 4, bike.z)), STEP_MS);
		expect(step!.run.death.mia).not.toBeNull();
	});

	it('hurts a Cyclone parked beside it, once, and it still rides; one across the road not at all', () => {
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const hurt = (off: number) => {
			const steps = play(goesOff(away(), at(bike.x + bike.hd + off, bike.z)), 1000);
			const left = steps.at(-1)!.run.cars!.find((c) => c.id === bike.id)!;
			expect(left).toMatchObject({ dead: false, x: bike.x, z: bike.z });
			return { left: left.health, rang: steps.flatMap((s) => s.cars ?? []).length };
		};
		const whole = rules.drive!.tuning.classes.cyclone.health;
		expect(hurt(2)).toEqual({ left: whole - 1, rang: 1 });
		expect(hurt(MINE.vehicle + 1)).toEqual({ left: whole, rang: 0 });
		const after1 = after(goesOff(away(), at(bike.x + 3, bike.z)), 1000);
		const on = placePilot({ ...after1, scouts: [] }, rules, at(bike.x, bike.z - 0.9), 0);
		expect(after(on, STEP_MS, use).drive).toMatchObject({ cls: 'cyclone', health: whole - 1 });
	});

	it('breaks the windows and knocks at the walls beside it, as a missile does, and brings no house down', () => {
		const { lot } = sim.layout.buildings[0]!;
		const run = away();
		const steps = play(goesOff(run, at((lot.x0 + lot.x1) / 2, lot.z0 - 2.6)), 20_000);
		expect(blew(steps)).toHaveLength(1);
		const end = steps.at(-1)!.run;
		expect(end.broken!.length).toBeGreaterThan(run.broken!.length);
		expect(end.ruins?.buildings.hurt[0]).toBeDefined();
		expect(rules.ruins!.fallen(0)).toBe(false);
	});

	it('sets off a mine close by a moment later, and not one well away', () => {
		const run: Run = {
			...planted(away(), [at(-60, 0), at(-60 + MINE.chain - 0.5, 0), at(-60 + 3 * MINE.chain, 0)]),
			scouts: [scoutAt(world, at(-61, 0), 0)]
		};
		const steps = play(run, 2000);
		const when = steps.flatMap((s, k) =>
			(s.mines?.blew ?? []).map(({ x }) => ({ x, ms: k * STEP_MS }))
		);
		expect(when.map((w) => w.x)).toEqual([-60, -60 + MINE.chain - 0.5]);
		expect(when[1]!.ms - when[0]!.ms).toBeGreaterThanOrEqual(MINE.chainMs - STEP_MS);
		expect(when[1]!.ms - when[0]!.ms).toBeLessThan(MINE.chainMs + 3 * STEP_MS);
		expect(steps.at(-1)!.run.mines!.set.map((m) => m.id)).toEqual([2]);
		// Even one not armed yet.
		const fresh = {
			...run,
			mines: {
				...run.mines!,
				set: run.mines!.set.map((m) => (m.id === 1 ? { ...m, setAt: run.clock } : m))
			}
		};
		expect(blew(play(fresh, 500))).toHaveLength(2);
	});

	it('comes of a wall falling on it, armed or not, and of no house further off', () => {
		const falls = rulesFor('&shotruin=0:falling');
		const { lot } = sim.layout.buildings[0]!;
		const z = (lot.z0 + lot.z1) / 2;
		const spots = [at(lot.x0 - 1, z), at((lot.x0 + lot.x1) / 2, z), at(lot.x0 - 30, z)];
		const run = planted(away(begin(falls)), spots, 0);
		const steps = play(run, 15_000, STAND, falls);
		const fell = steps.findIndex((s) => s.ruins?.events?.some((e) => e.kind === 'fall'));
		expect(fell).toBeGreaterThan(0);
		const gone = steps.flatMap((s, k) => (s.mines?.blew ?? []).map(() => k));
		expect(gone).toHaveLength(2);
		for (const k of gone) expect(k).toBeGreaterThan(fell);
		expect(gone[1]! * STEP_MS).toBeLessThan(fell * STEP_MS + MINE.fallMs + 100);
		expect(steps.at(-1)!.run.mines!.set.map((m) => m.id)).toEqual([2]);
	});
});

describe('the rest of the game without mines (#2901)', () => {
	it('is Earth’s only: Macross City has none, and nothing of theirs on a run or a step', () => {
		expect(begin().mines).toBeDefined();
		expect(calm.mines ?? null).toBeNull();
		const run = startRun(calm, { from: 'deck', speed: 0, stages: [] });
		expect('mines' in run).toBe(false);
		expect('mines' in stepRun(run, STAND, calm)).toBe(false);
	});

	it('starts the town the same but for them: same Scouts, same draws, and all of it plain data', () => {
		const run = { ...begin(), scouts: rules.scouts!.start };
		const none = startRun({ ...rules, mines: null }, { from: 'deck', speed: 0, stages: [] });
		expect(run.scouts).toEqual(startScouts(world, sim.spawn.position));
		expect({ ...run, mines: undefined, hand: none.hand }).toEqual({ ...none, mines: undefined });
		// The cells lie just where they would, drawn from the same place.
		const cells = (r: Run) => r.hand!.dropped.filter((d) => d.item.kind === 'cell');
		expect(cells(run)).toEqual(cells(none));
		expect(cells(run).length).toBeGreaterThan(0);
		const busy = planted(run, [at(-60, 0)]);
		expect(JSON.parse(JSON.stringify(busy.mines))).toEqual(busy.mines);
	});
});
