// Proximity mines in the Earth town (#2901), planted and walked onto as the game
// plays them: the pilot's hands through `stepRun`.
import { describe, expect, it } from 'vitest';
import { groundTop } from '../city/ground';
import { hitMany, TIERS } from '../combat/damage';
import { heldBy, mineNow, stepRun, useOffer, activeHold } from '../run';
import type { Run, RunStep } from '../run';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { stepEvents } from '../players/events';
import { calm, code, hands, use } from '../players/stepWorld.checks';
import { townLayout, townSpawn } from './town';
import { MINE, mineSpots } from './mines';
import { scoutAt, scoutUp, startScouts } from './scout';
import { soldierAt } from './soldier';
import {
	rulesFor,
	rules,
	begin,
	lyingIn,
	STAND,
	HOLD,
	DROP,
	FORWARD,
	play,
	after,
	blew,
	holding,
	planted,
	at,
	away,
	sim,
	world,
	doorwayMines
} from './mines.checks';
import { apart, dataOf, townOf } from './scout.checks';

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
	}, 60_000);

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
	it('takes a second to arm, and reports the arming tick once as its light comes on (#3458)', () => {
		const run = planted(away(), [at(-60, 0)], 0);
		const steps = play(run, MINE.armMs + 500);
		const armedSteps = steps
			.map((s, k) => ({ k, armed: s.mines?.armed, run: s.run }))
			.filter((x) => x.armed?.length);
		expect(armedSteps).toHaveLength(1);
		const [{ k, armed, run: armedRun }] = armedSteps as [
			{ k: number; armed: readonly Vec3[]; run: Run }
		];
		expect(armed).toEqual([at(-60, 0)]);
		const before = k > 0 ? steps[k - 1]!.run : run;
		expect(before.clock - before.mines!.set[0]!.setAt).toBeLessThan(MINE.armMs);
		expect(armedRun.clock - armedRun.mines!.set[0]!.setAt).toBeGreaterThanOrEqual(MINE.armMs);
		const worldEvents = stepEvents('ada', before, steps[k]!, rules).filter(
			(e) => e.kind === 'mines'
		);
		expect(worldEvents).toMatchObject([
			{ who: null, at: at(-60, 0), said: { armed: [at(-60, 0)] } }
		]);

		// If an Invid is already standing on it at armMs, it detonates immediately without emitting armed.
		const hot: Run = {
			...planted(away(), [at(-60, 0)], 0),
			scouts: [{ ...scoutAt(world, at(-60, 0), 0) }]
		};
		let now = hot;
		let ms = 0;
		const hotArmed: Vec3[] = [];
		for (; !now.mines || now.mines.set.length; ms += STEP_MS) {
			const step = stepRun({ ...now, scouts: hot.scouts! }, STAND, rules);
			hotArmed.push(...(step.mines?.armed ?? []));
			now = step.run;
		}
		expect(ms).toBeGreaterThan(MINE.armMs - 2 * STEP_MS);
		expect(ms).toBeLessThan(MINE.armMs + 2 * STEP_MS);
		expect(hotArmed).toEqual([]);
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
		// Every one of them: mines.sweep.test.ts.
		doorwayMines(4);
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

describe('a mine that kills its own pilot (#4219)', () => {
	const waved = rulesFor('&at=chase&wave=2');
	/** The pilot on foot 4.5 m from an armed mine on the second wave, `scouts` the only Invid about. */
	const beside = (scouts: NonNullable<Run['scouts']>, from = 4.5): Run => {
		const start = startRun(waved, { from: 'deck', speed: 0, stages: [] });
		expect(start.waves).toMatchObject({ index: 1, phase: 'fighting' });
		const run = placePilot({ ...start, drive: null }, waved, at(from, 0), 0);
		return { ...planted(run, [at(0, 0)]), scouts };
	};
	const scout = (id: number, x = -3) => scoutAt(world, at(x, 0), 0, id);
	const shot = (id: number) => {
		const s = scout(id, -40);
		return { ...s, health: { ...s.health, left: 0 } };
	};
	/** The step that kills the pilot, and what the next says of the run. */
	const lost = (run: Run) => {
		const [died, ended] = play(run, 2 * STEP_MS, STAND, waved) as [RunStep, RunStep];
		expect(blew([died])).toHaveLength(1);
		expect(died.run.death.mia).not.toBeNull();
		return ended;
	};

	it('counts the Invid it took with them', () => {
		const { over, run } = lost(beside([scout(1)]));
		expect(over).toMatchObject({ why: 'mia', kills: 1, scouts: 1, worth: TIERS.grunt, wave: 2 });
		expect(over!.score).toBeGreaterThan(0);
		expect(run.waves).toMatchObject({ kills: 1, scouts: 1, worth: TIERS.grunt });
	});

	it('counts one shot just before, on the step that says it is down, and each only once', () => {
		// The first falls in the step that kills the pilot; the mine's own has not fallen yet.
		expect(lost(beside([shot(1), scout(2)])).over).toMatchObject({
			kills: 2,
			scouts: 2,
			worth: 2 * TIERS.grunt
		});
	});

	it('counts what the same mine gives a pilot who lives, whoever it kills', () => {
		const soldier = { ...soldierAt(world, at(-3, 0), 0, 1) };
		const weak = { ...soldier, health: { ...soldier.health, left: 1 } };
		const guest = { ...scout(2), guest: true as const };
		const all = [weak, guest, scout(3)];
		const lived = after(beside(all, 40), 2 * STEP_MS, STAND, waved).waves!;
		expect(lived).toMatchObject({ kills: 2, scouts: 1 });
		const { kills, scouts, worth } = lived;
		expect(lost(beside(all)).over).toMatchObject({ kills, scouts, worth });
	});
});
