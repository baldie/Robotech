// A killed Enforcer comes down on whatever is under it (#4461, Experimental): in a run's
// rules, and in a shared world.
import { describe, expect, it } from 'vitest';
import { isCar } from '../city/kits';
import { footprintOf } from '../city/ruin';
import type { StreetSim } from '../city/street';
import { armoured } from '../earth/armourJump.checks';
import { riding } from '../earth/armourSkid.checks';
import { ENFORCER, enforcerAt, FRESH } from '../earth/enforcer';
import { CRUSH, ENFORCER_FALL, into, outOf } from '../earth/enforcerBody';
import { pickCrush } from '../earth/enforcerCrush';
import { royalAt } from '../earth/royal';
import { scoutAt, scoutUp, type Scout } from '../earth/scout';
import { at, dataOf, townOf } from '../earth/scout.checks';
import { soldierAt } from '../earth/soldier';
import { trooperAt } from '../earth/trooper';
import { EXPERIMENTS } from '../experiments';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, stepWorld } from '../players/world';
import {
	applyHit,
	pilotInvincible,
	stepRun,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { buildCityRules } from './cityRules';
import { jsonUnsafe } from './json.checks';
import { startRun } from './start';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (more: string): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${more}`), code, { sim });
const OFF = rulesFor('');
const ON = rulesFor('&enforcercrush=on');
const EAST = Math.PI / 2;
const STILL = hands();
/** In the main street, its feet here and its face to the east: it lies from here to 10 m on. */
const FEET = { x: 140, z: 0 };
const FAR = at(-420, -300);

/** One killed, `ms` from hitting the ground. */
function falling(spot = FEET, heading = EAST, ms = 60, id = 50): Scout {
	const s = enforcerAt(world, spot, heading, id);
	return {
		...s,
		health: { ...s.health, left: 0 },
		enforcer: { ...FRESH, fall: { ms: ENFORCER_FALL.hitMs - ms, hit: false } }
	};
}
/** `ahead` of its feet and `side` to its right. */
const by = (ahead: number, side = 0, s = falling()): Vec3 => outOf(s, { x: side, y: 0, z: ahead });

const begin = (r: RunRules): Run => ({
	...startRun(r, { from: 'deck', speed: 0, stages: [], draw: 3 }),
	scouts: []
});
const stood = (p: Vec3, scouts: readonly Scout[] = [falling()], r = ON): Run => ({
	...placePilot(begin(r), r, p, 0),
	scouts
});
function play(run: Run, ms: number, r = ON, input: RunInput = STILL): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms / STEP_MS; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const end = (steps: readonly RunStep[]) => steps.at(-1)!.run;
const harm = (run: Run) => run.pilotHurt?.damage ?? 0;
const left = (run: Run, id: number) => {
	const { health } = run.scouts!.find((s) => s.id === id)!;
	return health.left / health.max;
};

describe('a falling Enforcer (#4461)', () => {
	it('is an Experimental switch, off by default', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'enforcercrush');
		expect(entry).toMatchObject({ label: 'Falling Enforcers crush', issue: 4461, tag: 'sim' });
		expect(entry!.options.map((o) => o.value)).toEqual([null, 'on']);
		const words = ['', '?enforcercrush=off', '?enforcercrush=on'];
		expect(words.map(pickCrush)).toEqual([false, false, true]);
		expect(ON.scouts!.crush).toBeDefined();
		expect(OFF.scouts).not.toHaveProperty('crush');
	});

	it('kills the Scouts and the Soldier under it, and nobody clear of it; off, nobody', () => {
		const under = [by(3), by(8, 3), by(8, -3)].map((p, k) => scoutAt(world, p, EAST, k + 1));
		const soldier = soldierAt(world, by(5.5), EAST, 4);
		const clear = [by(5, 8), by(5, -8), by(-4), by(14)].map((p, k) =>
			scoutAt(world, p, EAST, k + 10)
		);
		const all = [falling(), ...under, soldier, ...clear];
		const after = play(stood(FAR, all), 200);
		const up = end(after).scouts!.filter(scoutUp);
		expect(up.map((s) => s.id)).toEqual([10, 11, 12, 13]);
		expect(up.every((s) => s.health.left === s.health.max)).toBe(true);
		// Each told as any that falls is, once.
		expect(after.flatMap((s) => s.scouts?.down ?? [])).toHaveLength(5);
		expect(end(play(stood(FAR, all, OFF), 200, OFF)).scouts!.filter(scoutUp)).toHaveLength(8);
	});

	it('badly hurts a Shock Trooper and a Battloid, puts neither down, and is not felt under the ground', () => {
		const dug = trooperAt(world, by(5), EAST, 1);
		const out = { ...dug.trooper!, phase: 'up' as const, sunk: 0, sunkBefore: 0 };
		const big = [{ ...dug, trooper: out }, royalAt(world, by(8), EAST, 2, 0, 'pink')];
		for (const s of big) {
			const run = end(play(stood(FAR, [falling(), s]), 200));
			expect(left(run, s.id), s.kind).toBeLessThan(0.5);
			expect(left(run, s.id), s.kind).toBeGreaterThan(0);
		}
		expect(left(end(play(stood(FAR, [falling(), dug]), 200)), 1)).toBe(1);
	});

	it('hurts a pilot under it and puts them on the ground, out from under it, and kills nobody who was whole', () => {
		for (const side of [0, 2, -3.5]) {
			const steps = play(stood(by(7, side)), 3000);
			const hit = steps.find((s) => s.death?.pilot)!;
			expect(hit, `${side}`).toBeDefined();
			expect(hit.scouts!.heavy!.crash).toHaveLength(1);
			expect(hit.run.foot!.tossed?.how).toBe('down');
			expect(harm(hit.run)).toBeGreaterThan(1 / 3);
			const { death, foot } = end(steps);
			expect(death.mia).toBeFalsy();
			expect(foot!.tossed).toBeUndefined();
			expect(Math.abs(into(falling(), foot!.position).x), `${side}`).toBeGreaterThan(4.4);
			expect(steps.filter((s) => s.death)).toHaveLength(1);
		}
		for (const p of [by(5, 6), by(8, -6), by(-3), by(12)])
			expect(harm(end(play(stood(p), 200)))).toBe(0);
		expect(harm(end(play(stood(by(7), undefined, OFF), 200, OFF)))).toBe(0);
	});

	it('finishes a pilot who was badly hurt already', () => {
		const run = { ...stood(by(7)), pilotHurt: { damage: 0.7, safeUntil: 0, healsAt: 1e9 } };
		const steps = play(run, 200);
		expect(!!end(steps).death.mia).toBe(true);
		expect(steps.find((s) => s.death?.mia)?.pilotDown).toEqual({ blast: false });
	});

	it('never kills a whole player when two land together, on foot or on the Cyclone (#4514)', () => {
		const pair = (gapTicks: number) => [
			falling(FEET, EAST, 60, 50),
			falling({ x: FEET.x + 2, z: FEET.z }, EAST, 60 + gapTicks * STEP_MS, 51)
		];
		const crashes = (steps: readonly RunStep[]) =>
			steps.flatMap((s) => s.scouts?.heavy?.crash ?? []).length;

		for (const gap of [0, 1, 10]) {
			// On foot: both crash, only the first hurts and puts them down, never MIA.
			const footSteps = play(stood(by(7), pair(gap)), 500);
			expect(crashes(footSteps), `foot gap=${gap}: both crash`).toBe(2);
			expect(end(footSteps).death.mia, `foot gap=${gap}: alive`).toBeFalsy();
			const footHits = footSteps.filter((s) => s.death?.pilot);
			expect(footHits, `foot gap=${gap}: hurt once`).toHaveLength(1);
			expect(pilotInvincible(footHits[0]!.run), `foot gap=${gap}: grace active`).toBe(true);
			expect(harm(end(footSteps)), `foot gap=${gap}: one crush`).toBeCloseTo(CRUSH.pilot, 6);

			// On the Cyclone (standing and riding): thrown once, hurt once, alive.
			for (const speed of [0, 12]) {
				const p = by(5, 1);
				const ride = { ...riding(ON, p.x, p.z, EAST, speed), scouts: pair(gap) };
				const rideSteps = play(ride, 500);
				expect(crashes(rideSteps), `bike v=${speed} gap=${gap}: both crash`).toBe(2);
				expect(end(rideSteps).death.mia, `bike v=${speed} gap=${gap}: alive`).toBeFalsy();
				const off = rideSteps.filter((s) => s.drive?.thrown);
				expect(off, `bike v=${speed} gap=${gap}: thrown once`).toHaveLength(1);
				expect(pilotInvincible(off[0]!.run), `bike v=${speed} gap=${gap}: grace active`).toBe(true);
				expect(
					rideSteps.filter((s) => s.death?.pilot),
					`bike v=${speed} gap=${gap}: hurt once`
				).toHaveLength(1);
				expect(harm(end(rideSteps)), `bike v=${speed} gap=${gap}: one crush`).toBeCloseTo(
					CRUSH.pilot,
					6
				);
			}
		}

		// Sibling vehicle paths (armour and car): two landing together still take only one hit.
		for (const gap of [0, 10]) {
			const p = by(7, 1);
			const arm = { ...armoured(ON, p.x, p.z, 0), scouts: pair(gap) };
			const armSteps = play(arm, 500);
			expect(crashes(armSteps), `armour gap=${gap}: both crash`).toBe(2);
			expect(arm.drive!.health - end(armSteps).drive!.health, `armour gap=${gap}: one hit`).toBe(1);
			expect(end(armSteps).death.mia, `armour gap=${gap}: alive`).toBeFalsy();

			const kit = ON.drive!;
			const parked = kit.cars.find((c) => c.cls === 'car')!;
			const base = stood(p, pair(gap));
			const boarded = kit.code.boardCar(
				{ car: parked, runs: false, seized: true },
				base.cars,
				kit.tuning
			);
			const drive = { ...boarded, x: p.x, y: p.y, z: p.z, heading: 0, health: 3, dead: false };
			const foot = kit.code.seatedPilot(base.foot!, drive, kit.code.STILL, ON.foot!.tuning);
			const inCar: Run = { ...base, drive, foot, footBefore: foot };
			const carSteps = play(inCar, 500);
			expect(crashes(carSteps), `car gap=${gap}: both crash`).toBe(2);
			expect(inCar.drive!.health - end(carSteps).drive!.health, `car gap=${gap}: one hit`).toBe(1);
			expect(end(carSteps).death.mia, `car gap=${gap}: alive`).toBeFalsy();
		}

		// Once the short grace window expires, a later Enforcer landing on the still-injured player finishes them.
		const p = by(5, 1);
		const first = end(play({ ...riding(ON, p.x, p.z, EAST, 0), scouts: [falling()] }, 2000));
		expect(first.death.mia).toBeFalsy();
		expect(pilotInvincible(first)).toBe(false);
		expect(harm(first)).toBeCloseTo(CRUSH.pilot, 6);
		const now = first.foot!.position;
		const second = end(
			play({ ...first, scouts: [falling({ x: now.x - 5, z: now.z }, EAST, 60, 52)] }, 200)
		);
		expect(!!second.death.mia).toBe(true);
	});

	it('takes one hit off the Cyclone’s armour', () => {
		const p = by(7, 1);
		const run = { ...armoured(ON, p.x, p.z, 0), scouts: [falling()] };
		const after = end(play(run, 400));
		expect(run.drive!.health - after.drive!.health).toBe(1);
		expect(after.death.mia).toBeFalsy();
	});

	it('throws a rider off the Cyclone, standing or riding, and leaves the bike fit to ride', () => {
		for (const speed of [0, 12]) {
			const p = by(5, 1);
			const run = { ...riding(ON, p.x, p.z, EAST, speed), scouts: [falling()] };
			const steps = play(run, 2500);
			const off = steps.filter((s) => s.drive?.thrown);
			expect(off, `${speed} m/s`).toHaveLength(1);
			expect(off[0]!.drive).toMatchObject({ out: true, bike: true });
			expect(harm(off[0]!.run)).toBeGreaterThan(0);
			const after = end(steps);
			expect(after.death.mia).toBeFalsy();
			expect(after.drive ?? null).toBeNull();
			expect(after.cars!.find((c) => c.id === run.drive!.id)).toMatchObject({ dead: false });
		}
	});

	it('spares whoever has a roof over them', () => {
		const house = sim.layout.buildings.find((b) => !b.prefab && b.parts[0]!.y1 === 4)!;
		const plan = footprintOf(house);
		const z = (plan.z0 + plan.z1) / 2;
		const one = { ...falling(), position: at(plan.x0 - 4, z) };
		const inside = scoutAt(world, by(7, 0, one), EAST, 1);
		const outside = scoutAt(world, by(2.5, 0, one), EAST, 2);
		const put = (s: Scout, ahead: number): Scout => ({ ...s, position: by(ahead, 0, one) });
		const run = end(play(stood(FAR, [one, put(inside, 7), put(outside, 2.5)]), 200));
		expect(run.scouts!.filter(scoutUp).map((s) => s.id)).toEqual([1]);
	});

	it('does it where it lands, shot out of the air', () => {
		const flies = stood(at(0, 0), [enforcerAt(world, { x: 180, z: 0 }, EAST, 50)]);
		let run = flies;
		for (let t = 0; t < 90 * 60 && run.scouts![0]!.position.y < 9; t++)
			run = stepRun(run, STILL, ON).run;
		expect(run.scouts![0]!.flight?.phase).toBe('air');
		const shot = { victim: { kind: 'scout', id: 50 }, damage: ENFORCER.health * 4 } as const;
		run = applyHit(run, shot, ON).run;
		const steps = play(run, 15_000);
		const k = steps.findIndex((s) => s.scouts?.heavy?.crash);
		const [down] = steps[k]!.scouts!.heavy!.crash!;
		const before = steps[k - 1]!.run;
		const here = { ...scoutAt(world, down!, EAST, 1), position: down! };
		const after = stepRun({ ...before, scouts: [...before.scouts!, here] }, STILL, ON).run;
		expect(left(after, 1)).toBe(0);
	});

	it('gives time to get out from under it', () => {
		const one = { ...falling(), enforcer: FRESH };
		const runs = hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true }) });
		const from = placePilot(begin(ON), ON, by(7), 0);
		const run = { ...from, scouts: [one] };
		expect(harm(end(play(run, 2600)))).toBeGreaterThan(0);
		expect(harm(end(play(run, 2600, ON, runs)))).toBe(0);
	});

	it('flattens a car parked under it, and not one clear of it', () => {
		const street = ON.street as StreetSim;
		const cars = sim.dressing.filter((p) => isCar(p.item));
		const stands = (p: Vec3) => ({ ...falling(), position: p });
		const start = stood(FAR);
		stepRun(start, STILL, ON);
		const car = cars.find((c) => street.isWhole(c) && Math.hypot(c.x - FAR.x, c.z - FAR.z) > 60)!;
		const beside = (off: number) => stands({ x: car.x - 6, y: car.y, z: car.z + off });
		play({ ...start, scouts: [beside(12)] }, 200);
		expect(street.isWhole(car)).toBe(true);
		play({ ...start, scouts: [beside(0)] }, 200);
		expect(street.isWhole(car)).toBe(false);
	});
});

describe('a falling Enforcer in a shared world (#4461)', () => {
	it('hurts each player under it, whoever they are, and no one clear of it', () => {
		const who = ['ada', 'ben'];
		for (const under of [['ada'], ['ben'], who]) {
			const seat = (id: string) => stood(under.includes(id) ? by(7, id === 'ada' ? 1 : -1) : FAR);
			let shared = joinWorld(createWorld(seat('ada'), 'ada'), 'ben', seat('ben'));
			const told: string[] = [];
			for (let t = 0; t < 30; t++) {
				const out = stepWorld(shared, { ada: STILL, ben: STILL }, ON);
				shared = out.world;
				expect(jsonUnsafe(out.events)).toEqual([]);
				for (const id of who) if (out.steps[id]!.death?.pilot) told.push(id);
			}
			const hurt = who.filter((id) => harm(seatOf(shared, id)) > 0);
			expect(hurt).toEqual(under);
			expect(told.sort()).toEqual(under);
			for (const id of who) expect(shared.players[id]!.mia).toBeFalsy();
		}
	});

	it('never kills a whole player when two land together in a shared world (#4514)', () => {
		const who = ['ada', 'ben'];
		for (const gap of [0, 1]) {
			const pair = [
				falling(FEET, EAST, 60, 50),
				falling({ x: FEET.x + 2, z: FEET.z }, EAST, 60 + gap * STEP_MS, 51)
			];
			const ada = stood(by(7, 1), pair);
			const p = by(5, -1);
			const ben = { ...riding(ON, p.x, p.z, EAST, 0), scouts: pair };
			let shared = joinWorld(createWorld(ada, 'ada'), 'ben', ben);
			for (let t = 0; t < 30; t++) shared = stepWorld(shared, { ada: STILL, ben: STILL }, ON).world;
			for (const id of who) {
				expect(shared.players[id]!.mia, `${id} gap=${gap}: alive`).toBeFalsy();
				expect(harm(seatOf(shared, id)), `${id} gap=${gap}: one crush`).toBeCloseTo(CRUSH.pilot, 6);
			}
		}
	});
});
