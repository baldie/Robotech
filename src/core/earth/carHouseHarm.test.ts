// A car set off by an Invid harms a house as that Invid, not as the player (#3571):
// a lesser Invid's car blast (and any chain of cars it sets off) stops just short of
// the house's last leg; an Enforcer's, a Royal Command Battloid's or the player's can fell it.
import { describe, expect, it } from 'vitest';
import { CAR_BLAST } from '../city/carBlast';
import { isCar } from '../city/kits';
import { footprintOf, RUIN, RUIN_STAGES, toughness, type RuinEvent } from '../city/ruin';
import type { RuinSim } from '../city/ruinSim';
import { StreetSim } from '../city/street';
import { type MovedCar } from '../drive';
import { CAR_FUSE, fuseDelayed } from '../drive/fuse';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import { ENFORCER, enforcerAt, FRESH, type EnforcerMind } from './enforcer';
import { beamLine } from './enforcerBeam';
import { outOf } from './enforcerBody';
import { FELLS, INVID_HARM } from './houseHarm';
import { discsFrom } from './invidDiscs';
import { royalAt } from './royal';
import { scoutAt, type Scout } from './scout';
import { at, dataOf, townOf } from './scout.checks';
import { SOLDIER, soldierAt } from './soldier';
import { trooperAt } from './trooper';
import type { InvidKind } from './tremors';

const OPEN = '&saddlegun=off&bigger=waves';
const { sim, world } = townOf(5, OPEN);
const { layout } = sim;
const rules: RunRules = buildCityRules(dataOf(5, OPEN), code, { sim });
const street = rules.street as StreetSim;
const ruinsSim = rules.ruins as RuinSim;
const kit = rules.drive!;
const KINDS = Object.keys(FELLS) as InvidKind[];
const STAND = hands();
const FAR = at(-420, -300);

/** A plain house (toughness 80) clear all round. */
const HOUSE = layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
const plan = footprintOf(layout.buildings[HOUSE]!);
const mid = { x: (plan.x0 + plan.x1) / 2, z: (plan.z0 + plan.z1) / 2 };
const wall = at(plan.x0 + 0.3, mid.z, 1.2);
/** Just outside its west wall: well inside RUIN.reach.missile's full-damage zone (3 m). */
const BESIDE = at(plan.x0 - 2, mid.z);

const fresh = (): Run => ({
	...placePilot(startRun(rules, { from: 'deck', speed: 0, stages: [] }), rules, FAR, 0),
	scouts: []
});
const hurt = (run: Run, id = HOUSE) => run.ruins?.buildings.hurt[id];

/** Steps `run` through `stepRun` for `seconds`, returning every step and the house's ruin events. */
function play(run: Run, seconds: number, house = HOUSE) {
	const steps: RunStep[] = [];
	const events: RuinEvent[] = [];
	for (let k = 0; k < Math.ceil((seconds * 1000) / STEP_MS); k++) {
		const step = stepRun(run, STAND, rules);
		steps.push(step);
		for (const e of step.ruins?.events ?? []) if (e.building === house) events.push(e);
		run = step.run;
	}
	return { run, steps, events };
}

/** A house already worn down to heavy damage (just over its last leg) by Scout claws. */
function wornHouse(base: Run = fresh(), house = HOUSE): Run {
	const p = footprintOf(layout.buildings[house]!);
	const spot = at(p.x0 + 0.3, (p.z0 + p.z1) / 2, 1.2);
	let run = base;
	for (let k = 0; k < 60; k++) {
		const now = { ...run, clock: run.clock + STEP_MS };
		const said: RunStep = {
			run: now,
			contact: null,
			hit: null,
			invidHits: [{ who: 'scout', at: spot, damage: INVID_HARM.claw }]
		};
		run = rules.ruins!.step(run, said, rules).run;
	}
	return run;
}

/** A small non-bike car boarded at `spot`, pilot seated inside it, with `health`. */
function seatedAt(base: Run, spot: Vec3, health = 3): Run {
	const car = kit.cars.find((c) => c.cls === 'car')!;
	const boarded = kit.code.boardCar({ car, runs: false, seized: true }, base.cars, kit.tuning);
	const drive = { ...boarded, x: spot.x, y: spot.y, z: spot.z, heading: 0, health, dead: false };
	const foot = kit.code.seatedPilot(base.foot!, drive, kit.code.STILL, rules.foot!.tuning);
	return { ...base, drive, foot, footBefore: foot };
}

/** A moved car parked at `spot`, whole (`health`), off the street. */
const movedCar = (id: number, spot: Vec3, more: Partial<MovedCar> = {}): MovedCar => ({
	id,
	x: spot.x,
	y: spot.y,
	z: spot.z,
	heading: 0,
	health: 3,
	dead: false,
	...more
});

/** Runs `RuinSim` alone with `blasts` delivered on one step and then lets any fall play out. */
function ruinWith(run: Run, step: Partial<RunStep>, house = HOUSE) {
	const events: RuinEvent[] = [];
	for (let k = 0; k < 25 * 60; k++) {
		const now = { ...run, clock: run.clock + STEP_MS };
		const said: RunStep = { run: now, contact: null, hit: null, ...(k === 0 ? step : {}) };
		const out = rules.ruins!.step(run, said, rules);
		run = out.run;
		for (const e of out.ruins?.events ?? []) if (e.building === house) events.push(e);
	}
	return { run, events };
}

describe('a car blast harms a house by who set it off (#3571)', () => {
	it.each([...KINDS, undefined] as const)(
		'a moved or street car blown by %s respects FELLS on a badly hurt house',
		(who) => {
			const canFell = who === undefined || FELLS[who];
			const blast = { id: 0, at: BESIDE, ...(who ? { who } : {}) };
			for (const via of [
				{ carBlasts: [blast] },
				{ street: { blasts: [{ ...blast, at: { ...BESIDE, y: 1 } }] } }
			] as const) {
				const base = wornHouse();
				expect(hurt(base)!.hp).toBeGreaterThan(80 * RUIN_STAGES.share.lastLeg);
				const { run, events } = ruinWith(base, via);
				const stages = events.flatMap((e) => e.stage ?? []);
				expect(stages.includes('lastLeg')).toBe(canFell);
				expect(events.some((e) => e.kind === 'wounded')).toBe(canFell);
				expect(events.some((e) => e.kind === 'fall')).toBe(canFell);
				if (!canFell) expect(hurt(run)!.hp).toBeGreaterThan(80 * RUIN_STAGES.share.lastLeg);
			}
		}
	);

	it('the player’s own car blasts do exactly the damage they do today, with no Invid tag', () => {
		const fromMoved = ruinWith(fresh(), { carBlasts: [{ id: 0, at: BESIDE }] });
		const fromStreet = ruinWith(fresh(), {
			street: { blasts: [{ id: 0, at: { ...BESIDE, y: 1 } }] }
		});
		// Within 3 m of the wall: full RUIN.damage.missile (22) off 80 = 58.
		expect(hurt(fromMoved.run)!.hp).toBe(80 - RUIN.damage.missile);
		expect(hurt(fromStreet.run)!.hp).toBe(80 - RUIN.damage.missile);
		// Mid-reach (6 m off the wall: halfway between 3 m and 9 m -> 11).
		const midRange = at(plan.x0 - 6, mid.z);
		const partial = ruinWith(fresh(), { carBlasts: [{ id: 0, at: midRange }] });
		expect(hurt(partial.run)!.hp).toBeCloseTo(80 - RUIN.damage.missile / 2, 9);
		// A lesser Invid's car blast still does that same damage while above the floor.
		const scoutBlast = ruinWith(fresh(), { carBlasts: [{ id: 0, at: BESIDE, who: 'scout' }] });
		expect(hurt(scoutBlast.run)!.hp).toBe(80 - RUIN.damage.missile);
	});
});

describe('Invid setting off a car in stepRun (#3571)', () => {
	const blowDriven = (run: Run, scouts: readonly Scout[], more: Partial<Run> = {}) => {
		const start = { ...run, scouts, ...more };
		// Let the Invid empty the car and light its fuse.
		const lit = play(start, 10);
		const burning = lit.steps.map((s) => s.run.drive?.burning).find((f) => f);
		expect(burning, 'the Invid lit the car’s fuse').toBeDefined();
		// Pilot gets out (or stays in) — either way, let the fuse burn down and any fall play out.
		const parked = kit.code.parkCar(lit.run.drive!, lit.run.clock);
		const after = play(
			{
				...placePilot(lit.run, rules, FAR, 0),
				drive: null,
				cars: [...(lit.run.cars ?? []).filter((c) => c.id !== parked.id), parked],
				scouts: []
			},
			CAR_FUSE.ms / 1000 + 20
		);
		const blasts = [...lit.steps, ...after.steps].flatMap((s) => s.carBlasts ?? []);
		const events = [...lit.events, ...after.events];
		return { burning: burning!, blasts, events, run: after.run };
	};

	it('a Scout clawing a car beside a house sets it off as scout and never starts the last leg', () => {
		const base = seatedAt(wornHouse(), BESIDE, 3);
		const scout = scoutAt(world, { x: BESIDE.x - 2, z: BESIDE.z }, Math.PI / 2, 1);
		const { burning, blasts, events, run } = blowDriven(base, [scout]);
		expect(burning.by).toBe('scout');
		expect(blasts.some((b) => b.who === 'scout')).toBe(true);
		expect(events.some((e) => e.stage === 'lastLeg' || e.kind === 'fall')).toBe(false);
		expect(hurt(run)!.hp).toBeGreaterThan(80 * RUIN_STAGES.share.lastLeg);
	});

	it('a Soldier’s laser sets off a car as soldier and never starts the last leg', () => {
		const base = seatedAt(wornHouse(), BESIDE, 1);
		const from = { x: BESIDE.x - 8, z: BESIDE.z };
		const s = soldierAt(world, from, Math.PI / 2, 50);
		const laser = { phase: 'aim' as const, ms: SOLDIER.laser.aimMs - 20, at: { ...BESIDE, y: 1 } };
		const { burning, blasts, events, run } = blowDriven(base, [
			{ ...s, soldier: { ...s.soldier!, laser } }
		]);
		expect(burning.by).toBe('soldier');
		expect(blasts.some((b) => b.who === 'soldier')).toBe(true);
		expect(events.some((e) => e.stage === 'lastLeg' || e.kind === 'fall')).toBe(false);
		expect(hurt(run)!.hp).toBeGreaterThan(80 * RUIN_STAGES.share.lastLeg);
	});

	it('a Shock Trooper’s discs set off a car as shockTrooper and never starts the last leg', () => {
		const base = seatedAt(wornHouse(), BESIDE, 1);
		const trooper = trooperAt(world, { x: BESIDE.x - 20, z: BESIDE.z }, Math.PI / 2, 50);
		const discs = discsFrom('t0', [at(BESIDE.x - 4, BESIDE.z, 1)], { ...BESIDE, y: 1 });
		const { burning, blasts, events, run } = blowDriven(base, [trooper], { discs });
		expect(burning.by).toBe('shockTrooper');
		expect(blasts.some((b) => b.who === 'shockTrooper')).toBe(true);
		expect(events.some((e) => e.stage === 'lastLeg' || e.kind === 'fall')).toBe(false);
		expect(hurt(run)!.hp).toBeGreaterThan(80 * RUIN_STAGES.share.lastLeg);
	});

	it('an Enforcer’s beam sets off a car as enforcer and brings a badly hurt house down', () => {
		const base = seatedAt(wornHouse(), BESIDE, 1);
		const from = { x: BESIDE.x - 16, z: BESIDE.z };
		const s = enforcerAt(world, from, Math.PI / 2, 50);
		const line = beamLine(world, outOf(s, ENFORCER.muzzle), {
			...BESIDE,
			y: BESIDE.y + ENFORCER.at
		});
		const enforcer: EnforcerMind = { ...FRESH, phase: 'beam', aim: BESIDE, line };
		const { burning, blasts, events } = blowDriven(base, [{ ...s, enforcer }]);
		expect(burning.by).toBe('enforcer');
		expect(blasts.some((b) => b.who === 'enforcer')).toBe(true);
		expect(events.some((e) => e.stage === 'lastLeg')).toBe(true);
		expect(events.some((e) => e.kind === 'fall')).toBe(true);
	});

	it('a Royal Command Battloid’s swarm sets off a car as royalCommand and brings a badly hurt house down', () => {
		const base = seatedAt(wornHouse(), BESIDE, 1);
		const royal = royalAt(world, { x: BESIDE.x - 20, z: BESIDE.z }, Math.PI / 2, 50);
		const p = at(BESIDE.x - 2, BESIDE.z, 1);
		const missile = {
			id: 'r0',
			by: 50,
			nth: 0,
			at: p,
			before: p,
			dir: { x: 1, y: 0, z: 0 },
			aim: { ...BESIDE, y: 1 },
			from: p,
			ageMs: 900,
			blind: true as const
		};
		const { burning, blasts, events } = blowDriven(base, [royal], { swarm: [missile] });
		expect(burning.by).toBe('royalCommand');
		expect(blasts.some((b) => b.who === 'royalCommand')).toBe(true);
		expect(events.some((e) => e.stage === 'lastLeg')).toBe(true);
		expect(events.some((e) => e.kind === 'fall')).toBe(true);
	});

	it('a Cyclone lost with its rider carries the Invid that killed them (#3571)', () => {
		const bike = kit.cars.find((c) => c.cls === 'cyclone')!;
		const rideAt = (base: Run, scouts: readonly Scout[]): Run => {
			const boarded = kit.code.boardCar({ car: bike, runs: true }, base.cars, kit.tuning);
			const drive = { ...boarded, x: BESIDE.x, y: 0, z: BESIDE.z, heading: 0 };
			const foot = kit.code.seatedPilot(base.foot!, drive, kit.code.STILL, rules.foot!.tuning);
			return { ...base, drive, foot, footBefore: foot, scouts };
		};
		const scout = scoutAt(world, { x: BESIDE.x - 2, z: BESIDE.z }, Math.PI / 2, 1);
		const enforcerBase = enforcerAt(world, { x: BESIDE.x - 16, z: BESIDE.z }, Math.PI / 2, 50);
		const line = beamLine(world, outOf(enforcerBase, ENFORCER.muzzle), {
			...BESIDE,
			y: BESIDE.y + ENFORCER.at
		});
		const enforcer: Scout = {
			...enforcerBase,
			enforcer: { ...FRESH, phase: 'beam', aim: BESIDE, line }
		};
		for (const [invid, foe] of [
			['scout', scout],
			['enforcer', enforcer]
		] as const) {
			const { steps, events } = play(rideAt(wornHouse(), [foe]), 10);
			const blast = steps.flatMap((s) => s.carBlasts ?? []).find((b) => b.id === bike.id);
			const endDrive = steps.at(-1)!.run.drive!;
			expect(blast, `${invid} blew the Cyclone`).toEqual({
				id: bike.id,
				at: { x: endDrive.x, y: endDrive.y, z: endDrive.z },
				who: invid
			});
			expect(Math.hypot(blast!.at.x - BESIDE.x, blast!.at.z - BESIDE.z)).toBeLessThan(2.5);
			const after = ruinWith(steps.at(-1)!.run, {});
			const fell = [...events, ...after.events].some(
				(e) => e.stage === 'lastLeg' || e.kind === 'fall'
			);
			expect(fell).toBe(FELLS[invid]);
		}
	});
});

describe('through a chain of cars (#3571)', () => {
	it.each(['scout', 'enforcer', undefined] as const)(
		'moved -> moved -> moved carries %s to the house at the end of the chain',
		(who) => {
			const canFell = who === undefined || FELLS[who];
			const ids = kit.cars.filter((c) => c.cls !== 'cyclone').map((c) => c.id);
			expect(ids.length).toBeGreaterThanOrEqual(3);
			const base = wornHouse();
			const until = base.clock + 2 * STEP_MS;
			// Three cars in a line west of the house: A is 10 m off the wall (out of RUIN.reach.missile = 9 m),
			// B is 6 m off (chaining), C is 2 m off the wall. Only C reaches full damage; A reaches none.
			const a = movedCar(ids[0]!, at(plan.x0 - 10, mid.z), {
				health: 0,
				dead: true,
				burning: { until, ...(who ? { by: who } : {}) }
			});
			const b = movedCar(ids[1]!, at(plan.x0 - 6, mid.z), { health: 3, dead: true });
			const c = movedCar(ids[2]!, at(plan.x0 - 2, mid.z), { health: 3, dead: false });
			const { run, steps, events } = play(
				{ ...base, cars: [a, b, c] },
				(CAR_FUSE.ms * 2) / 1000 + 22
			);
			const blasts = steps.flatMap((s) => s.carBlasts ?? []);
			expect(blasts.map((x) => x.id)).toEqual([ids[0], ids[1], ids[2]]);
			for (const blew of blasts) {
				expect(blew.who).toBe(who);
				if (who === undefined) expect('who' in blew).toBe(false);
			}
			expect(events.some((e) => e.stage === 'lastLeg')).toBe(canFell);
			expect(events.some((e) => e.kind === 'fall')).toBe(canFell);
			if (!canFell) expect(hurt(run)!.hp).toBeGreaterThan(80 * RUIN_STAGES.share.lastLeg);
		}
	);

	it.each(['scout', 'enforcer', undefined] as const)(
		'moved -> parked street car -> moved -> house carries %s through StreetSim and blastsOnMoved',
		(who) => {
			const canFell = who === undefined || FELLS[who];
			// Pick the parked street car closest to a non-depot house.
			const pair = street.placements
				.map((p, prop) => ({ p, prop }))
				.filter(({ p }) => isCar(p.item))
				.flatMap(({ p, prop }) =>
					layout.buildings
						.map((b, house) => ({
							p,
							prop,
							house,
							d: b.depot ? Infinity : ruinsSim.ruins.distance(house, { x: p.x, y: p.y + 1, z: p.z })
						}))
						.filter(({ d }) => d < 12)
				)
				.sort((a, b) => a.d - b.d)[0];
			expect(pair, 'a parked street car within a car-chain of a house').toBeDefined();
			const { p, prop, house } = pair!;
			const maxHp = toughness(layout.buildings[house]!, { mul: RUIN_STAGES.hpMul });
			const hp = footprintOf(layout.buildings[house]!);
			const hmid = { x: (hp.x0 + hp.x1) / 2, z: (hp.z0 + hp.z1) / 2 };
			const dx = p.x - hmid.x,
				dz = p.z - hmid.z;
			const len = Math.hypot(dx, dz) || 1;
			const ux = dx / len,
				uz = dz / len;
			// Trigger car A sits 2.5 m beyond the street car (well outside RUIN.reach.missile = 9 m);
			// relay B sits 3 m toward the house and relay C sits 6.5 m toward it (within full/heavy blast reach of the house).
			const triggerSpot = at(p.x + ux * 2.5, p.z + uz * 2.5);
			const relay1Spot = at(p.x - ux * 3, p.z - uz * 3);
			const relay2Spot = at(p.x - ux * 6.5, p.z - uz * 6.5);
			const others = kit.cars.filter(
				(c) => c.cls !== 'cyclone' && (Math.abs(c.x - p.x) > 0.1 || Math.abs(c.z - p.z) > 0.1)
			);
			const [triggerId, relay1Id, relay2Id] = [others[0]!.id, others[1]!.id, others[2]!.id];
			const base = wornHouse(fresh(), house);
			const until = base.clock + 2 * STEP_MS;
			const trigger = movedCar(triggerId, triggerSpot, {
				health: 0,
				dead: true,
				burning: { until, ...(who ? { by: who } : {}) }
			});
			const relay1 = movedCar(relay1Id, relay1Spot, { health: 3, dead: false });
			const relay2 = movedCar(relay2Id, relay2Spot, { health: 3, dead: false });
			// Pre-wear the street car so the trigger blast (10) reaches CAR_BLAST.hp (12).
			const nowStreet = base.street!;
			const wornStreet = {
				...nowStreet,
				damage: {
					...nowStreet.damage,
					taken: {
						...nowStreet.damage.taken,
						[prop]: CAR_BLAST.hp - CAR_BLAST.missileDamage
					}
				}
			};
			const { run, steps, events } = play(
				{ ...base, cars: [trigger, relay1, relay2], street: wornStreet },
				(CAR_FUSE.ms * 3) / 1000 + 22,
				house
			);
			const streetBlasts = steps
				.flatMap((s) => s.street?.blasts ?? [])
				.filter((b) => b.id === prop);
			expect(streetBlasts).toHaveLength(1);
			expect(streetBlasts[0]!.who).toBe(who);
			const relayBlasts = steps
				.flatMap((s) => s.carBlasts ?? [])
				.filter((b) => b.id === relay1Id || b.id === relay2Id);
			expect(relayBlasts.map((b) => b.id)).toEqual([relay1Id, relay2Id]);
			for (const b of relayBlasts) expect(b.who).toBe(who);
			if (who === undefined) {
				expect('who' in streetBlasts[0]!).toBe(false);
				for (const b of relayBlasts) expect('who' in b).toBe(false);
			}
			expect(events.some((e) => e.stage === 'lastLeg')).toBe(canFell);
			expect(events.some((e) => e.kind === 'fall')).toBe(canFell);
			if (!canFell) expect(hurt(run, house)!.hp).toBeGreaterThan(maxHp * RUIN_STAGES.share.lastLeg);
		}
	);

	it.each(['scout', 'enforcer', undefined] as const)(
		'parked street car -> parked street car carries %s across a street chain',
		(who) => {
			const sample = street.placements.find((p) => isCar(p.item))!;
			const cars = [
				{ ...sample, x: 0, y: 0, z: 0, yaw: 0 },
				{ ...sample, x: 2.5, y: 0, z: 0, yaw: 0 }
			];
			const simStreet = new StreetSim(cars, { lowPower: false });
			const base = fresh();
			// Car 0 is about to blow; car 1 is pre-worn so car 0's blast (10) reaches CAR_BLAST.hp (12).
			const state = {
				...simStreet.start,
				damage: {
					...simStreet.start.damage,
					taken: { 0: CAR_BLAST.hp, 1: CAR_BLAST.hp - CAR_BLAST.missileDamage },
					fuses: [{ key: 0, fuse: { until: STEP_MS, ...(who ? { by: who } : {}) } }]
				}
			};
			let run: Run = { ...base, street: state, cars: [] };
			const blasts: { readonly id: number; readonly who?: InvidKind }[] = [];
			for (let k = 0; k < Math.ceil((CAR_FUSE.ms + 500) / STEP_MS); k++) {
				const next = { ...run, clock: run.clock + STEP_MS };
				const out = simStreet.step(run, { run: next, contact: null, hit: null }, rules);
				for (const b of out.street?.blasts ?? []) blasts.push(b);
				run = out.run;
			}
			expect(blasts.map((b) => b.id)).toEqual([0, 1]);
			for (const b of blasts) {
				expect(b.who).toBe(who);
				if (who === undefined) expect('who' in b).toBe(false);
			}
		}
	);

	it('cutscene fuse delay preserves who set the car off', () => {
		expect(fuseDelayed({ until: 1000, by: 'scout' }, 500)).toEqual({ until: 1500, by: 'scout' });
		expect(fuseDelayed({ until: 1000 }, 500)).toEqual({ until: 1500 });
	});

	it('a lesser Invid’s car blast never finishes off a house already on its last leg, while a player’s blast does', () => {
		// Push the house into its last leg with mines first.
		let base = fresh();
		for (let k = 0; k < 3; k++) {
			const now = { ...base, clock: base.clock + STEP_MS };
			base = rules.ruins!.step(
				base,
				{ run: now, contact: null, hit: null, mines: { blew: [wall] } },
				rules
			).run;
		}
		// 80 - 66 = 14 (still just above lastLeg 12); one more takes it to 0, so set hp to 10 (in lastLeg).
		const five: Run = {
			...base,
			ruins: {
				...base.ruins!,
				buildings: {
					...base.ruins!.buildings,
					hurt: { ...base.ruins!.buildings.hurt, [HOUSE]: { ...hurt(base)!, hp: 10 } }
				}
			}
		};
		const spared = ruinWith(five, { carBlasts: [{ id: 0, at: BESIDE, who: 'scout' }] });
		expect(hurt(spared.run)!.hp).toBe(10);
		expect(spared.events.some((e) => e.kind === 'fall')).toBe(false);
		const finished = ruinWith(five, { carBlasts: [{ id: 0, at: BESIDE }] });
		expect(finished.events.some((e) => e.kind === 'fall')).toBe(true);
	});
});
