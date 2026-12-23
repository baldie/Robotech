// A driven car rammed into the parked Veritech (#1510, David 2026-12-14:
// "driving cars should be able to collide with the veritech (and cause damage
// depending on how fast)"; both take it). The car stops against the
// machine's fitted solids (onfoot/shape machineSolids, the shape the pilot
// and the foes already meet), never drives through and never shoves it; the
// car takes the wall's crash rule, the Veritech a share of its armour by the
// impact speed: nothing for a parking bump, more the harder.
import { describe, expect, it } from 'vitest';
import type { Box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { defaultGuardianTuning, tuningAt, type ModeState } from '../guardian/mode';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { PARKED } from '../depot/pose';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import * as onFoot from '../onfoot';
import { machineSolids } from '../onfoot/shape';
import { pushClear } from '../onfoot/pilot';
import type { FootSurroundings } from '../onfoot/exit';
import { TAKEOFF } from '../spare/takeoff';
import { shieldCapacity } from '../collision/shield';
import { allFoes, foeVictim } from '../body/foes';
import { shieldLeft } from '../combat/foeShield';
import { foeBody } from '../foes/bodies';
import { applyHit, stepRun, type Run, type RunInput } from '../run';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { isRunStart, startRun } from '../net/start';
import { DRIVE, STILL, stepDrive, type Drive } from './drive';
import { bodyHarm } from './impact';

const G = defaultGuardianTuning;
/** The small car (`car`): quick, top 20 m/s. */
const CAR = { hw: 0.9, hd: 2.1, h: 1.45 };
/** The street, its top at y 0, and nothing else. */
const STREET: Box = {
	center: { x: 0, y: -1, z: 0 },
	half: { x: 500, y: 1, z: 500 },
	orientation: { x: 0, y: 0, z: 0, w: 1 }
};
const EMPTY: FootSurroundings = { near: () => [STREET] };

const BATTLOID: ModeState = { ...PARKED, form: 'battloid', stand: 1, park: 0 };
/** A spare on its wheels (#674): the fighter, nothing unfolded. */
const WHEELS: ModeState = { ...PARKED, form: 'fighter', progress: 0, stand: 0, park: 0 };

const FORMS = [
	{ name: 'Fighter', mode: WHEELS },
	{ name: 'Guardian', mode: PARKED },
	{ name: 'Battloid', mode: BATTLOID }
] as const;

/** The machine parked at the origin facing +z, its soles (or its wheels) on the street at y 0. */
function parked(mode: ModeState): FlightState {
	const wheels = mode.form === 'fighter';
	const y = wheels ? TAKEOFF.rideHeight : tuningAt(G, mode.stand, mode.park).footHeight;
	return { position: { x: 0, y, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, speed: 0 };
}

/** The lowest of its solids (a leg, or the fuselage on its wheels): what a car meets. */
function lowest(solids: readonly Box[]): Box {
	return solids.reduce((a, b) => (b.center.y - b.half.y < a.center.y - a.half.y ? b : a));
}

/** Whether the car's body (its two circles, as stepDrive pushes them) stands in any of `boxes`. */
function inside(d: Drive, boxes: readonly Box[]): boolean {
	const off = CAR.hd - CAR.hw;
	for (const s of [1, -1]) {
		const c = { x: d.x + Math.sin(d.heading) * off * s, z: d.z + Math.cos(d.heading) * off * s };
		const was = { ...c };
		pushClear(boxes, c, d.y + DRIVE.kerb, d.y + CAR.h, CAR.hw);
		if (Math.hypot(c.x - was.x, c.z - was.z) > 1e-3) return true;
	}
	return false;
}

/**
 * A car coasting at `speed` straight across the street into the machine's
 * lowest solid from the -x side, stepped until it has struck and stopped
 * (or 3 s): the car at the end, the fastest strike, and whether it ever
 * ended a step inside.
 */
function ram(mode: ModeState, speed: number) {
	const solids = machineSolids(parked(mode), mode, G);
	const leg = lowest(solids);
	const start = leg.center.x - 9;
	let d: Drive = {
		id: 0,
		cls: 'car',
		x: start,
		y: 0,
		z: leg.center.z,
		heading: Math.PI / 2,
		health: DRIVE.classes.car.health,
		dead: false,
		vx: speed,
		vz: 0,
		vy: 0,
		steer: 0,
		seat: 'driver',
		roll: 0,
		pitch: 0,
		gas: 0,
		boost: 0
	};
	let struck = 0;
	let through = false;
	for (let i = 0; i < 180; i++) {
		const out = stepDrive(d, CAR, STILL, EMPTY, STEP_MS, DRIVE, null, {
			bodies: [{ key: 7, boxes: solids }]
		});
		d = out.drive;
		for (const s of out.event.struck ?? []) {
			expect(s.key).toBe(7);
			struck = Math.max(struck, s.speed);
		}
		if (inside(d, solids)) through = true;
	}
	return { d, struck, through, solids };
}

describe('a driven car rammed into the parked Veritech (#1510)', () => {
	it('harms the Veritech nothing below 8 m/s, about a tenth of its armour at 20, rising between', () => {
		expect(bodyHarm(5)).toBe(0);
		expect(bodyHarm(8)).toBe(0);
		expect(bodyHarm(12)).toBeGreaterThan(0);
		expect(bodyHarm(20)).toBeGreaterThan(bodyHarm(12));
		expect(bodyHarm(20)).toBeCloseTo(0.1, 5);
		// Flooring it (#1393, 25 m/s): noticeable, never crippling.
		expect(bodyHarm(25)).toBeLessThan(0.2);
	});

	for (const { name, mode } of FORMS) {
		describe(`parked in ${name}`, () => {
			it('stops a car at 5 m/s against it, unhurt, and the Veritech takes nothing', () => {
				const { d, struck, through, solids } = ram(mode, 5);
				expect(struck, 'it met the machine').toBeGreaterThan(0);
				expect(bodyHarm(struck)).toBe(0);
				expect(d.health).toBe(DRIVE.classes.car.health);
				// Stopped short of the leg, not through it, not rolling on into it.
				expect(d.x).toBeLessThan(lowest(solids).center.x);
				expect(d.vx).toBeLessThanOrEqual(0.01);
				expect(through).toBe(false);
			});

			it('hurts both at 20 m/s, more than at 12', () => {
				const fast = ram(mode, 20);
				const slow = ram(mode, 12);
				expect(bodyHarm(fast.struck)).toBeGreaterThan(bodyHarm(slow.struck));
				expect(bodyHarm(slow.struck)).toBeGreaterThan(0);
				expect(fast.d.health).toBeLessThan(slow.d.health);
				expect(slow.d.health).toBeLessThan(DRIVE.classes.car.health);
			});

			it('never ends a step inside its shape, at any speed', () => {
				for (const speed of [3, 8, 14, 20, 25]) {
					const { through, d, solids } = ram(mode, speed);
					expect(through, `${speed} m/s`).toBe(false);
					expect(d.x, `${speed} m/s`).toBeLessThan(lowest(solids).center.x);
				}
			});
		});
	}

	it('is not a wall for the window glass: no ram at the machine', () => {
		const solids = machineSolids(parked(PARKED), PARKED, G);
		const leg = lowest(solids);
		let d: Drive = {
			...ram(PARKED, 0).d,
			x: leg.center.x - 9,
			z: leg.center.z,
			heading: Math.PI / 2,
			vx: 20,
			vz: 0
		};
		let met = false;
		for (let i = 0; i < 30; i++) {
			const out = stepDrive(d, CAR, STILL, EMPTY, STEP_MS, DRIVE, null, {
				bodies: [{ key: 0, boxes: solids }]
			});
			expect(out.event.ram).toBeUndefined();
			if (out.event.struck?.length) met = true;
			d = out.drive;
		}
		expect(met).toBe(true);
	});
});

// The same on a real city's run, stepped by `stepRun`: the run's own drive
// step meets the parked machine, and its armour (the shield) takes the share.
const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const rules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	code
);
const coast: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};

/**
 * The pilot in the car nearest the parked machine, moved out along the
 * machine's right to 7 m off its right leg and coasting straight at it.
 */
function rammingRun(mode: ModeState, speed: number): Run {
	const run = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'drive', dying: false }]
	});
	const sole = run.craft.position.y - tuningAt(G, PARKED.stand, PARKED.park).footHeight;
	const y = mode.form === 'battloid' ? sole + tuningAt(G, 1, 0).footHeight : run.craft.position.y;
	const craft = { ...run.craft, position: { ...run.craft.position, y } };
	const leg = lowest(machineSolids(craft, mode, G));
	const r = rotateVector(craft.orientation, { x: 1, y: 0, z: 0 });
	const drive: Drive = {
		...run.drive!,
		x: leg.center.x + r.x * 7,
		y: sole,
		z: leg.center.z + r.z * 7,
		heading: Math.atan2(-r.x, -r.z),
		vx: -r.x * speed,
		vz: -r.z * speed,
		vy: 0
	};
	return { ...run, craft, craftBefore: craft, mode, drive };
}

function rammed(mode: ModeState, speed: number) {
	let run = rammingRun(mode, speed);
	const was = run;
	let events = 0;
	for (let i = 0; i < 180; i++) {
		const out = stepRun(run, coast, rules);
		if (out.drive?.step?.struck?.some((s) => s.key === 0)) events++;
		run = out.run;
	}
	const cap = shieldCapacity(run.shield, rules.shield!);
	return {
		armour: (run.shield.spent - was.shield.spent) / cap,
		car: was.drive!.health - run.drive!.health,
		moved: Math.hypot(
			run.craft.position.x - was.craft.position.x,
			run.craft.position.z - was.craft.position.z
		),
		events,
		run
	};
}

describe('the run meets a car rammed into the parked Veritech (#1510)', () => {
	for (const { name, mode } of FORMS.filter((f) => f.mode !== WHEELS)) {
		it(`in ${name}: a parking bump is free, a hard ram costs both, and the machine never moves`, () => {
			const bump = rammed(mode, 5);
			expect(bump.events).toBeGreaterThan(0);
			expect(bump.armour).toBe(0);
			expect(bump.car).toBe(0);
			const slow = rammed(mode, 12);
			const fast = rammed(mode, 20);
			expect(slow.armour).toBeGreaterThan(0);
			expect(fast.armour).toBeGreaterThan(slow.armour);
			expect(fast.armour).toBeCloseTo(0.1, 1);
			expect(fast.car).toBeGreaterThan(slow.car);
			expect(fast.moved).toBeLessThan(1e-6);
		});
	}

	/** A foe in the street and a car 9 m off coasting at it at 20 m/s, at its soles. */
	function atFoe() {
		const run = startRun(rules, {
			from: 'chase',
			speed: 150,
			stages: [
				{ kind: 'drive', dying: false },
				{ kind: 'foes', count: 1 }
			]
		});
		const index = allFoes(run).findIndex((f) => !!f);
		expect(index).toBeGreaterThanOrEqual(0);
		const foe = allFoes(run)[index]!;
		const body = foeBody(foe, rules.pods);
		const drive: Drive = {
			...run.drive!,
			x: foe.position.x - 9,
			y: Math.min(...body.map((b) => b.center.y - b.half.y)),
			z: foe.position.z,
			heading: Math.PI / 2,
			vx: 20,
			vz: 0,
			vy: 0
		};
		return { run: { ...run, drive } as Run, index, foe, drive };
	}

	it('hurts an intruder the car rams, by the same rule (David on #1510)', () => {
		const { run, index, foe, drive } = atFoe();
		let r = run;
		let hit = false;
		for (let i = 0; i < 40; i++) {
			const out = stepRun(r, coast, rules);
			if (out.drive?.step?.struck?.some((s) => s.key > 0)) hit = true;
			r = out.run;
		}
		expect(hit).toBe(true);
		expect(r.drive!.health).toBeLessThan(drive.health);
		// The intruder took its share too.
		expect(allFoes(r)[index]!.health.left).toBeLessThan(foe.health.left);
	});

	it('takes the same share off an intruder whether or not it was hit before (#2712)', () => {
		const { run, index } = atFoe();
		const shields = rules.foeShields!;
		const vigour = (r: Run) => {
			const f = allFoes(r)[index]!;
			return f.health.left + (f.shield ? shieldLeft(f.shield, r.clock, shields.shield) : 0);
		};
		/** What the first ram costs it, as a share of `bodyHarm` at that speed: the hits it was sized on. */
		const sizedOn = (from: Run) => {
			let r = from;
			for (let i = 0; i < 40; i++) {
				const out = stepRun(r, coast, rules);
				const struck = out.drive?.step?.struck?.find((s) => s.key === 1 + index);
				if (struck && bodyHarm(struck.speed) > 0)
					return (vigour(r) - vigour(out.run)) / bodyHarm(struck.speed);
				r = out.run;
			}
			throw new Error('the car never rammed it');
		};
		const shot = applyHit(run, { victim: foeVictim(run, index), damage: 0.125 }, rules).run;
		expect(allFoes(shot)[index]!.shield).toBeTruthy();
		const hit = sizedOn(shot);
		expect(hit).toBeGreaterThan(0);
		expect(sizedOn(run)).toBeCloseTo(hit, 6);
	});
});

describe('`?shotdrive=ram` (#1510, for `npm run shot`)', () => {
	it('parks the Guardian across the car’s way, and the car floored at it rams it', () => {
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'drive' as const, dying: false, ahead: 30 }]
		};
		expect(isRunStart(start)).toBe(true);
		let run = startRun(rules, start);
		expect(run.mode).toMatchObject({ form: 'guardian', park: 1 });
		const floored: RunInput = { ...coast, foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) };
		const was = run.shield.spent;
		let speed = 0;
		for (let i = 0; i < 240 && !speed; i++) {
			const out = stepRun(run, floored, rules);
			speed = out.drive?.step?.struck?.find((s) => s.key === 0)?.speed ?? 0;
			run = out.run;
		}
		expect(bodyHarm(speed), 'it reached the Guardian hard').toBeGreaterThan(0);
		expect(run.shield.spent).toBeGreaterThan(was);
	});
});

describe('a ram through to the hull (#1510 review)', () => {
	it('is told as a hull hit when the shield is down', () => {
		const run = rammingRun(PARKED, 20);
		const cap = shieldCapacity(run.shield, rules.shield!);
		// Its shield already spent, just now: nothing refills it before the ram lands.
		let r: Run = {
			...run,
			shield: { ...run.shield, spent: cap, hitAt: run.clock, calmAt: run.clock }
		};
		let told = false;
		for (let i = 0; i < 180 && !told; i++) {
			const out = stepRun(r, coast, rules);
			if (out.death?.hull) told = true;
			r = out.run;
		}
		expect(told).toBe(true);
		expect(r.death.hits).toBeGreaterThan(run.death.hits);
	});
});
