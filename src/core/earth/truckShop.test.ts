// Lunk's truck full shop on Earth (#3439): bigger tank (x3), hand blaster (x3),
// armour gun (x3), missiles (x3), protoculture canister, and two mines — all
// paid in scrap between waves, surviving the spare Cyclone and Victory into endless.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { ARMOUR, ARMOUR_SLOTS, createArmour, standsArmoured } from '../drive/armour';
import { ECONOMY, STORE_ITEMS, TRUCK_ITEMS, type Goods } from '../economy/economy';
import { applyAct } from '../net/acts';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput, sampleInput } from '../net/input';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { BLASTER } from '../onfoot/blaster';
import { SHOULDER } from '../onfoot/camera';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { applyHit, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { WAVES } from '../waves/waves';
import { CELLS } from './cells';
import { ENFORCER, enforcerAt } from './enforcer';
import { enforcerTakes, outOf } from './enforcerBody';
import { BELT, PICKUP } from './pickups';
import { total } from './pickups.checks';
import { ROYAL, royalAt } from './royal';
import { scoutAt, scoutUp } from './scout';
import { dataOf, townOf } from './scout.checks';
import { soldierAt } from './soldier';
import { TRUCK, truckTail } from './trucks';
import { truckLines, truckNow, truckRefusal } from './truckStep';

const { sim, world } = townOf(5, '&saddlegun=off');
const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `&scout=off&saddlegun=off${more}`), code, { sim });
const rules = rulesFor();
const trucks = sim.layout.trucks ?? [];
const STILL = hands();
const FIRE = hands({ fire: () => true });
const MISSILES = hands({ missile: () => true });
const CHANGE = Math.ceil(ARMOUR.changeMs / (1000 / 60)) + 2;
const OPENS = Math.ceil((TRUCK.gateMs / 1000) * 60) + 2;

const buying = (...items: readonly string[]): RunInput => {
	const asked = new Set<string>(items);
	return hands({ buy: (item) => asked.delete(item) });
};

function play(run: Run, ticks: number, input: RunInput = STILL, r = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const last = (steps: readonly RunStep[]) => steps.at(-1)!.run;

const behind = (k = 0, r = rules): Run =>
	startRun(r, { from: 'deck', speed: 0, stages: [{ kind: 'truck', truck: k }] });
const open = (k = 0, r = rules): Run => last(play(behind(k, r), OPENS, STILL, r));
const scrap = (run: Run, have: number): Run => ({ ...run, scrap: { ...run.scrap!, have } });
const tank = (run: Run, level: number, max = run.tank!.max): Run => ({
	...run,
	tank: { level, max }
});
const buyOne = (run: Run, item: string, r = rules): RunStep => {
	expect(
		truckLines(run, r).some((l) => l.item === item),
		`${item} is sold at the truck`
	).toBe(true);
	return play(run, 1, buying(item), r)[0]!;
};

/** Pilot on foot aimed at a Scout's centre `off` m ahead on the main street. */
function aimingScout(base: Run, off = 12): Run {
	const target = { x: -60, y: 1.2, z: 0 };
	const at = { x: target.x + off, y: 0, z: target.z - SHOULDER.right };
	const placed = placePilot(base, rules, at, Math.atan2(-1, 0));
	const pitch = Math.atan2(target.y - (onFoot.PILOT.height - 0.12 + SHOULDER.up), off);
	return {
		...placed,
		drive: null,
		foot: { ...placed.foot!, pitch },
		scouts: [scoutAt(world, { x: target.x, z: target.z }, -Math.PI / 2, 1)]
	};
}

/** Mounted on the Cyclone and transformed into armour on the main street, facing +x. */
function armouredOnStreet(base: Run, r = rules): Run {
	const bike = base.cars!.find((c) => !c.dead && !c.blown)!;
	const beside = placePilot(base, r, { x: bike.x, y: 0, z: bike.z - 0.9 }, 0);
	const on = last(play(beside, 1, use, r));
	const heading = Math.PI / 2;
	const positioned: Run = {
		...on,
		drive: { ...on.drive!, x: -40, y: 0, z: 0, heading, vx: 0, vz: 0 },
		foot: { ...on.foot!, yaw: heading, facing: heading, pitch: 0 },
		tank: { ...on.tank!, level: on.tank!.max },
		scouts: []
	};
	const up = last(
		play(last(play(positioned, 1, hands({ transform: () => true }), r)), CHANGE, STILL, r)
	);
	expect(standsArmoured(up.drive)).toBe(true);
	return up;
}

describe('Lunk’s truck shop on Earth (#3439)', () => {
	it('sells all six lines at any of the three trucks between waves, and crosses the wire once', () => {
		expect(TRUCK_ITEMS).toEqual(['tank', 'blaster', 'gun', 'missiles', 'canister', 'mines']);
		const source = buying(...TRUCK_ITEMS);
		const record = sampleInput(source, 0, { stick: false, skip: false });
		expect(record.presses).toEqual([
			'buyTank',
			'buyBlaster',
			'buyGun',
			'buyMissiles',
			'buyCanister',
			'buyMines'
		]);
		const l = createLatch();
		latch(l, record);
		const replay = replayInput(l, record);
		expect(TRUCK_ITEMS.filter((i) => replay.buy!(i))).toEqual([...TRUCK_ITEMS]);
		expect(TRUCK_ITEMS.filter((i) => replay.buy!(i))).toEqual([]);

		// Every one of the three trucks sells all six lines between waves, and shuts during a wave.
		const waving: RunRules = { ...rules, waves: WAVES };
		for (let k = 0; k < TRUCK.count; k++) {
			let run = scrap(tank(open(k), 4), 100);
			expect(truckNow(run, rules)).toBe(k);
			for (const item of TRUCK_ITEMS) {
				const step = buyOne(run, item);
				expect(step.store, `truck ${k} buying ${item}`).toEqual({ bought: item });
				run = step.run;
			}
			const fighting: Run = {
				...run,
				waves: { index: 0, phase: 'fighting', phaseMs: 0, escorts: [] }
			};
			for (const item of TRUCK_ITEMS) expect(truckRefusal(fighting, waving, item)).toBe('closed');
		}
	});

	it('gives each of the four upgrades three levels with the table prices, then reads Maxed', () => {
		let run = scrap(open(), 200);
		expect(truckLines(run, rules)).toEqual([
			{ item: 'tank', level: { now: 0, of: 3 }, price: 6 },
			{ item: 'blaster', level: { now: 0, of: 3 }, price: 6 },
			{ item: 'gun', level: { now: 0, of: 3 }, price: 8 },
			{ item: 'missiles', level: { now: 0, of: 3 }, price: 8 },
			{ item: 'canister', level: null, price: 3 },
			{ item: 'mines', level: null, price: 3 }
		]);
		const expected = {
			tank: [6, 10, 14],
			blaster: [6, 10, 14],
			gun: [8, 12, 16],
			missiles: [8, 12, 16]
		} as const;
		const sizes = [14, 18, 22] as const;
		for (const item of ['tank', 'blaster', 'gun', 'missiles'] as const) {
			for (let lv = 0; lv < 3; lv++) {
				const line = truckLines(run, rules).find((l) => l.item === item)!;
				expect(line).toEqual({ item, level: { now: lv, of: 3 }, price: expected[item][lv] });
				const beforeScrap = run.scrap!.have;
				const step = buyOne(run, item);
				expect(step.store).toEqual({ bought: item });
				run = step.run;
				expect(run.scrap!.have).toBe(beforeScrap - expected[item][lv]!);
				if (item === 'tank') expect(run.tank!.max).toBe(sizes[lv]);
			}
			const maxedLine = truckLines(run, rules).find((l) => l.item === item)!;
			expect(maxedLine).toEqual({ item, level: { now: 3, of: 3 }, price: null });
			expect(truckRefusal(run, rules, item as Goods as never)).toBe('maxed');
			const refused = buyOne(run, item);
			expect(refused.store).toEqual({ refused: { item, why: 'maxed' } });
		}
	});

	it('hand blaster upgrades cut shots for a Scout to 30, 18 and 10 (two charges, no fewer) with the same ping', () => {
		const shootUntilDead = (level: number) => {
			let run = scrap(open(), 100);
			for (let i = 0; i < level; i++) run = buyOne(run, 'blaster').run;
			run = aimingScout(run);
			let shots = 0;
			let ping: number | undefined;
			const press = hands({ shoot: () => true });
			for (let guard = 0; guard < 100 && scoutUp(run.scouts![0]!); guard++) {
				// Step until cooled and ready to fire again.
				const step = stepRun(run, press, rules);
				run = step.run;
				if (step.blaster?.shot) {
					shots++;
					ping = step.blaster.ping?.reach;
					// Hold off gapMs so next press fires; if overheated, let it cool fully.
					const coolTicks = run.blaster?.gunLocked
						? 240
						: Math.ceil((BLASTER.gapMs / 1000) * 60) + 2;
					run = last(play(run, coolTicks, STILL));
				} else {
					run = last(play(run, 30, STILL));
				}
			}
			return { shots, ping, dead: !scoutUp(run.scouts![0]!) };
		};
		const l1 = shootUntilDead(1);
		const l2 = shootUntilDead(2);
		const l3 = shootUntilDead(3);
		expect(l1).toEqual({ shots: 30, ping: BLASTER.ping, dead: true });
		expect(l2).toEqual({ shots: 18, ping: BLASTER.ping, dead: true });
		expect(l3).toEqual({ shots: 10, ping: BLASTER.ping, dead: true });
		// At top level, one full charge (6 shots) must NOT kill a Scout: it takes two charges, no fewer.
		expect(l3.shots).toBeGreaterThan(BLASTER.gun.base);
		expect(l3.shots).toBeLessThanOrEqual(BLASTER.gun.base * 2);
	});

	it('armour gun upgrades add a third more damage each level, double at level 3', () => {
		const singleHitDamage = (level: number) => {
			let run = scrap(open(), 100);
			for (let i = 0; i < level; i++) run = buyOne(run, 'gun').run;
			const up = armouredOnStreet(run);
			const withScout: Run = {
				...up,
				scouts: [scoutAt(world, { x: up.drive!.x + 15, z: 0 }, -Math.PI / 2, 1)]
			};
			const before = withScout.scouts![0]!.health.left;
			const steps = play(withScout, 10, FIRE);
			const hitStep = steps.find((s) => s.armour?.shot?.lands === 'target')!;
			expect(hitStep).toBeDefined();
			return before - hitStep.run.scouts![0]!.health.left;
		};
		const d0 = singleHitDamage(0);
		const d1 = singleHitDamage(1);
		const d2 = singleHitDamage(2);
		const d3 = singleHitDamage(3);
		expect(d0).toBeCloseTo(ARMOUR.gun.damage, 4);
		expect(d1).toBeCloseTo(d0 * (4 / 3), 4);
		expect(d2).toBeCloseTo(d0 * (5 / 3), 4);
		expect(d3).toBeCloseTo(d0 * 2, 4);
	});

	it('missile upgrades grow the salvo to 5, 6 and 8, and still reload for free at every level', () => {
		expect(ARMOUR_SLOTS).toBeGreaterThanOrEqual(16);
		const expected = [4, 5, 6, 8] as const;
		const reloadTicks = Math.ceil((ARMOUR.missiles.reloadMs / 1000) * 60) + 5;
		for (let lv = 0; lv < expected.length; lv++) {
			let run = scrap(open(), 100);
			for (let i = 0; i < lv; i++) run = buyOne(run, 'missiles').run;
			// Spend all remaining scrap so we prove reloading costs zero scrap.
			run = scrap(run, 0);
			const up = armouredOnStreet(run);
			const bunch: Run = {
				...up,
				scouts: Array.from({ length: 8 }, (_, k) =>
					scoutAt(
						world,
						{ x: up.drive!.x + 50 + Math.floor(k / 3) * 5, z: ((k % 3) - 1) * 5 },
						-Math.PI / 2,
						k + 1
					)
				)
			};
			// Fire first salvo.
			const firstSteps = play(last(play(bunch, 1, MISSILES)), 60, STILL);
			const launched1 = firstSteps.reduce((n, s) => n + (s.armour?.launched ?? 0), 0);
			// The first step itself also launches missile 0.
			const press1 = stepRun(bunch, MISSILES, rules);
			const rest1 = play(press1.run, 60, STILL);
			const total1 =
				(press1.armour?.launched ?? 0) + rest1.reduce((n, s) => n + (s.armour?.launched ?? 0), 0);
			expect(total1, `level ${lv} first salvo`).toBe(expected[lv]);
			expect(launched1).toBeGreaterThan(0);

			// Wait out the 5 s reload with 0 scrap, then fire again for free.
			const afterReload = last(play(last(rest1), reloadTicks, STILL));
			expect(afterReload.drive!.armour!.missiles.reloadMs).toBe(0);
			expect(afterReload.scrap!.have).toBe(0);
			const press2 = stepRun(afterReload, MISSILES, rules);
			const rest2 = play(press2.run, 60, STILL);
			const total2 =
				(press2.armour?.launched ?? 0) + rest2.reduce((n, s) => n + (s.armour?.launched ?? 0), 0);
			expect(total2, `level ${lv} second free salvo`).toBe(expected[lv]);
		}
	});

	it('never touches the tank except a bought canister filling it, without repairing the Cyclone', () => {
		const hurt = (r: Run): Run => ({
			...r,
			cars: r.cars!.map((c) => ({ ...c, health: 1 }))
		});
		// None of the non-canister purchases touch tank.level.
		for (const item of ['tank', 'blaster', 'gun', 'missiles', 'mines'] as const) {
			const start = scrap(tank(open(), 4), 30);
			const step = buyOne(start, item);
			expect(step.store, item).toEqual({ bought: item });
			expect(step.run.tank!.level, `${item} leaves tank level alone`).toBe(4);
		}
		// Buying a canister with room in the tank fills the tank by CELLS.cell without repairing the Cyclone.
		const half = scrap(hurt(tank(open(), 4)), 10);
		const filled = buyOne(half, 'canister');
		expect(filled.store).toEqual({ bought: 'canister' });
		expect(filled.run.tank!.level).toBeCloseTo(4 + CELLS.cell, 6);
		expect(filled.run.scrap!.have).toBe(10 - 3);
		expect(filled.run.cars![0]!.health, 'refuelling never repairs the Cyclone').toBe(1);

		// With the tank full, a bought canister goes onto the belt (carried).
		const fullTank = scrap(hurt(tank(open(), CELLS.tank)), 10);
		const carried = buyOne(fullTank, 'canister');
		expect(carried.store).toEqual({ bought: 'canister' });
		expect(carried.run.tank!.level).toBe(CELLS.tank);
		expect(carried.run.cells!.belt).toBeCloseTo(CELLS.cell, 6);
		expect(carried.run.cells!.whole, 'carried bought canister does not mend on pour').toBe(0);

		// With partial room in the tank (1.5 ticks), tank tops off and the rest goes onto the belt.
		const nearFull = scrap(tank(open(), CELLS.tank - 1.5), 10);
		const split = buyOne(nearFull, 'canister');
		expect(split.store).toEqual({ bought: 'canister' });
		expect(split.run.tank!.level).toBeCloseTo(CELLS.tank, 6);
		expect(split.run.cells!.belt).toBeCloseTo(CELLS.cell - 1.5, 6);
	});

	it('refuses a canister when both tank and belt have no room, costing nothing', () => {
		const fullBoth: Run = {
			...scrap(tank(open(), CELLS.tank), 10),
			cells: { ...open().cells!, belt: BELT, whole: BELT }
		};
		expect(
			truckLines(fullBoth, rules).some((l) => l.item === 'canister'),
			'canister is sold at the truck'
		).toBe(true);
		expect(truckRefusal(fullBoth, rules, 'canister' as Goods as never)).toBe('full');
		const refused = buyOne(fullBoth, 'canister');
		expect(refused.store).toEqual({ refused: { item: 'canister', why: 'full' } });
		expect(refused.run.scrap!.have).toBe(10);

		// Less than PICKUP.room left in both tank and belt also refuses.
		const tight: Run = {
			...scrap(tank(open(), CELLS.tank - PICKUP.room / 2), 10),
			cells: { ...open().cells!, belt: BELT - PICKUP.room / 2, whole: 0 }
		};
		expect(truckRefusal(tight, rules, 'canister' as Goods as never)).toBe('full');
		expect(buyOne(tight, 'canister').run.scrap!.have).toBe(10);
	});

	it('leaves what a bought canister has no room for on the ground, never destroyed (#3966)', () => {
		// [tank, belt] before, [tank, belt, ground] after.
		const cases = [
			[10, 8, 10, 9, 2],
			[9, 9, 10, 9, 2],
			[8.5, 9, 10, 9, 1.5],
			[9.5, 7, 9.5, 9, 1],
			[8.5, 7.5, 10, 9, 0]
		] as const;
		for (const [level, belt, toTank, toBelt, ground] of cases) {
			const name = `tank ${level}, belt ${belt}`;
			const base = scrap(tank(open(), level), 10);
			const start: Run = { ...base, cells: { ...base.cells!, belt, whole: 0 } };
			const { run, store } = buyOne(start, 'canister');
			expect(store, name).toEqual({ bought: 'canister' });
			expect(run.scrap!.have, name).toBe(10 - 3);
			expect(total(run) - total(start), `${name}: every tick paid for`).toBeCloseTo(CELLS.cell, 6);
			expect(run.tank!.level, name).toBeCloseTo(toTank, 6);
			expect(run.cells!.belt, name).toBeCloseTo(toBelt, 6);
			const loose = run.cells!.droplets ?? [];
			expect(
				loose.reduce((n, d) => n + d.ticks, 0),
				name
			).toBeCloseTo(ground, 6);
			const feet = run.foot!.position;
			for (const { at, ticks } of loose) {
				expect(ticks, name).toBeLessThanOrEqual(PICKUP.bead + 1e-6);
				expect(Math.hypot(at.x - feet.x, at.z - feet.z), name).toBeLessThan(PICKUP.foot);
				expect(Math.abs(at.y - feet.y), name).toBeLessThan(0.5);
			}
			// With the belt emptied, they come to the pilot like any other droplet.
			const roomy: Run = { ...run, cells: { ...run.cells!, belt: 0 } };
			const later = last(play(roomy, 120));
			expect(later.cells!.belt, `${name}: picked up again`).toBeCloseTo(ground, 6);
		}
	});

	it('leaves the rest beside the Cyclone when bought in the saddle or in armour (#3966)', () => {
		const at = trucks[0]!;
		for (const armoured of [false, true]) {
			const name = armoured ? 'in armour' : 'in the saddle';
			const on = last(play(behind(), 1, use));
			expect(on.drive?.cls, name).toBe('cyclone');
			const armour = { ...createArmour(), k: 1, up: true };
			const spot = armoured ? truckTail(at, 0.4, -1.8) : truckTail(at, 3);
			const parked: Run = {
				...on,
				drive: {
					...on.drive!,
					...spot,
					y: 0,
					heading: at.yaw + Math.PI,
					vx: 0,
					vz: 0,
					...(armoured ? { armour } : {})
				},
				foot: { ...on.foot!, position: { x: spot.x, y: 0, z: spot.z } }
			};
			const ready = scrap(tank(last(play(parked, OPENS)), 9), 10);
			const start: Run = { ...ready, cells: { ...ready.cells!, belt: BELT, whole: 0 } };
			const { run, store } = buyOne(start, 'canister');
			expect(store, name).toEqual({ bought: 'canister' });
			expect(total(run) - total(start), name).toBeCloseTo(CELLS.cell, 1);
			const loose = run.cells!.droplets ?? [];
			expect(
				loose.reduce((n, d) => n + d.ticks, 0),
				name
			).toBeCloseTo(2, 1);
			for (const d of loose)
				expect(Math.hypot(d.at.x - spot.x, d.at.z - spot.z), name).toBeLessThan(PICKUP.ride);
		}
	});

	it('keeps every level on the spare Cyclone and through Victory into endless, resets on a new run, and leaves Macross City alone', () => {
		let run = scrap(open(), 200);
		for (const item of ['tank', 'blaster', 'gun', 'missiles'] as const)
			for (let lv = 0; lv < 3; lv++) run = buyOne(run, item).run;
		expect(run.tank!.max).toBe(22);

		// Destroy the Cyclone so a spare opens in a garage.
		const doomed: Run = {
			...placePilot(run, rules, { ...truckTail(trucks[0]!, 30), y: 0 }, 0),
			cars: run.cars!.map((c) => ({ ...c, health: 0, dead: true, burning: { until: run.clock } }))
		};
		const opened = last(play(doomed, 5));
		expect(opened.garages!.open).toHaveLength(1);
		expect(opened.tank!.max).toBe(22);
		expect(opened.tank!.level).toBeLessThan(CELLS.tank);
		expect(
			truckLines(opened, rules)
				.slice(0, 4)
				.every((l) => l.level?.now === 3 && l.price === null)
		).toBe(true);

		// Through Victory into endless: every level stays.
		const won: Run = { ...opened, waves: { index: 2, phase: 'won', phaseMs: 0, escorts: [] } };
		const endless = applyAct(won, { ...rules, waves: WAVES }, { kind: 'endless' });
		expect(endless.tank!.max).toBe(22);
		expect(
			truckLines(endless, rules)
				.slice(0, 4)
				.every((l) => l.level?.now === 3)
		).toBe(true);

		// A new run starts with none.
		const fresh = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		expect(fresh.tank!.max).toBe(CELLS.tank);
		expect(
			truckLines(fresh, rules)
				.slice(0, 4)
				.every((l) => l.level?.now === 0)
		).toBe(true);

		// Macross City's store and prices are untouched.
		expect(STORE_ITEMS).toEqual([
			'swarm',
			'rockets',
			'beacon',
			'rate',
			'capacity',
			'damage',
			'armour'
		]);
		expect(ECONOMY.levels.damage).toEqual([6, 10, 14]);
	});

	it('keeps the strongest Invid a fight against maxed gear (Soldier, Enforcer back, Royal Command Battloid)', () => {
		let maxed = scrap(open(), 200);
		for (const item of ['blaster', 'gun', 'missiles'] as const)
			for (let lv = 0; lv < 3; lv++) maxed = buyOne(maxed, item).run;

		// Soldier falls cleanly to a top-level hand blaster shot.
		const soldier = soldierAt(world, { x: -60, z: 0 }, -Math.PI / 2, 1);
		const onSoldier = { ...aimingScout(maxed), scouts: [soldier] };
		const sStep = stepRun(onSoldier, hands({ shoot: () => true }), rules);
		expect(scoutUp(sStep.run.scouts![0]!)).toBe(false);

		// Enforcer back weak spot does not melt under the top-level hand blaster (> 30 shots).
		const enf = enforcerAt(world, { x: 0, z: 0 }, 0, 2);
		const back = outOf(enf, { x: 0.4, y: 7.3, z: -3.4 });
		const blasterTable = (TRUCK as { readonly blasterDamage?: readonly number[] }).blasterDamage;
		expect(blasterTable).toBeDefined();
		const topBlaster = blasterTable!.at(-1)!;
		const enfShots = Math.ceil(
			ENFORCER.health /
				enforcerTakes(enf, { damage: topBlaster, at: back, shooter: { x: 0, y: 1, z: -12 } })
		);
		expect(enfShots).toBeGreaterThan(30);

		// Royal Command Battloid survives a full unguarded 8-missile salvo from the side (1x): still a fight!
		const rcb = royalAt(world, { x: 0, z: 0 }, 0, 3, 2, 'pink');
		const eightMissiles = 8 * ARMOUR.missileDamage;
		const afterSalvo = applyHit(
			{ ...maxed, scouts: [rcb] },
			{ victim: { kind: 'scout', id: 3 }, damage: eightMissiles, shooter: { x: 30, y: 1, z: 0 } },
			rules
		).run;
		expect(ROYAL.health).toBeGreaterThan(eightMissiles);
		expect(scoutUp(afterSalvo.scouts![0]!)).toBe(true);
		// And takes more than 3 seconds of maxed armour gun body fire.
		const gunDps = ARMOUR.gun.damage * 2 * (1000 / ARMOUR.gun.gapMs);
		expect(ROYAL.health / gunDps).toBeGreaterThan(3.5);
		expect(TIERS.grunt).toBe(6);
	});
});
