/**
 * Battloid carries a car as a shield and hurls it, in the run (#2356): the
 * Use lifts the car in front, fire from ahead lands on it, the Use sets it
 * down and the trigger hurls it. All on the fixed tick through `stepRun`,
 * the car itself a moved car in `run.cars`.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { boxOccluders } from '../world/occlusion';
import { foeVictim } from '../body/foes';
import { createHealth, isDown, type Tier } from '../combat/damage';
import { FOE_SHIELDS, shieldLeft } from '../combat/foeShield';
import { DEATH } from '../death/death';
import * as driveCode from '../drive';
import { DRIVE, type ParkedCar } from '../drive/drive';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import type { RoamShot } from '../guide/roam';
import type { Lead } from '../guide/lead';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	applyHit,
	carSoaks,
	createRun,
	liftNow,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import type { Role } from '../waves/waves';
import { defaultCarryTuning } from './carry';
import { CAR_THROW, HEAD_TOP, releaseMs } from './carThrow';
import { defaultGrappleTuning } from './grapple';
import { defaultGuardianTuning, pickGuardian, stepGuardian } from './guardian';

const t = defaultCarryTuning;
/** Steps the lift takes, and the pitch from the trigger to the release (#2843). */
const LIFT = Math.ceil(CAR_THROW.liftMs / STEP_MS) + 1;
const PITCH = Math.ceil(releaseMs() / STEP_MS) + 1;
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const passThrough: Graze = (_, after) => ({ state: after, contact: null });

function car(x: number, z: number): ParkedCar {
	return {
		id: 0,
		item: 'rivercars/sedan',
		cls: 'sedan',
		x,
		y: 0,
		z,
		heading: 0,
		hw: 0.9,
		hd: 2.3,
		h: 1.5
	};
}

function rules(on: boolean, parked: ParkedCar = car(0, 0)): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: {
				...defaultGuardianTuning,
				grapple: on ? defaultGrappleTuning : null,
				carry: on ? t : null
			},
			ground: [street],
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		drive: { cars: [parked], condition: () => 'whole', tuning: DRIVE, code: driveCode }
	};
}

/** The player: the Use on the listed steps, the trigger held on the listed steps, stood up to Battloid once. */
function player(script: {
	use?: readonly number[];
	fire?: (step: number) => boolean;
	stand?: boolean;
	walk?: boolean;
}): RunInput {
	let step = -1;
	let held = 0;
	return {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: script.walk ? -1 : 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
		},
		transform: () => false,
		hold: () => !!script.stand && held++ === 0,
		exit: () => script.use?.includes(step) ?? false,
		fire: () => script.fire?.(step) ?? false,
		foot: () => onFootCode.STAND_STILL
	};
}

function go(run: Run, input: RunInput, n: number, r: RunRules): { run: Run; steps: RunStep[] } {
	const steps: RunStep[] = [];
	for (let i = 0; i < n; i++) {
		const s = stepRun(run, input, r);
		run = s.run;
		steps.push(s);
	}
	return { run, steps };
}

/** A Battloid stood on the street, a car parked `ahead` m in front of its nose. */
function beside(ahead = 8, on = true) {
	const stood = go(createRun(rules(on), 'deck'), player({ stand: true }), 60 * 8, rules(on)).run;
	expect(stood.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	const p = stood.craft.position;
	const r = rules(on, car(p.x, p.z + ahead));
	return { run: stood, r, p };
}

/** Lifted on step 0, and up over the head. */
function lifted(ahead = 8) {
	const b = beside(ahead);
	const up = go(b.run, player({ use: [0] }), LIFT, b.r);
	expect(up.steps[0]!.carried?.kind).toBe('lift');
	return { ...b, run: up.run };
}
const carOf = (run: Run) => run.cars!.find((c) => c.id === 0)!;

describe('Battloid carries a car, in the run (#2356)', () => {
	it('a car in front: the Use reads Lift car, on by default, never with `?grapple=off` (#2476)', () => {
		expect(pickGuardian('', 'city')?.carry).toEqual(t);
		expect(pickGuardian('?grapple=off', 'city')?.carry).toBeNull();
		const { run, r } = beside();
		expect(liftNow(run, r)).toBe(0);
		expect(useOffer(run, r)).toBe('lift');
		const off = beside(8, false);
		expect(liftNow(off.run, off.r)).toBeNull();
		expect(useOffer(off.run, off.r)).not.toBe('lift');
	});

	it('the press lifts it over the head, and never gets the pilot out', () => {
		const { run, r, p } = lifted();
		expect(run.mode?.carry).toMatchObject({ car: 0 });
		const held = run.cars!.find((c) => c.id === 0)!;
		expect(held.y).toBeGreaterThan(run.craft.position.y + HEAD_TOP);
		expect(Math.abs(held.z - p.z)).toBeLessThan(1);
		expect(held.health).toBe(DRIVE.classes.sedan.health);
		expect(run.foot).toBeNull();
		expect(useOffer(run, r)).toBe('carry');
	});

	it('walks slower with it', () => {
		const free = beside();
		const walked = go(free.run, player({ walk: true }), 120, free.r).run;
		const { run, r } = lifted();
		const laden = go(run, player({ walk: true }), 120, r).run;
		const from = run.craft.position.z;
		expect(laden.craft.position.z - from).toBeLessThan(
			(walked.craft.position.z - free.run.craft.position.z) * 0.8
		);
		// It stays in the hand, overhead.
		const held = laden.cars!.find((c) => c.id === 0)!;
		expect(Math.abs(held.z - laden.craft.position.z)).toBeLessThan(1);
		expect(held.y).toBeGreaterThan(laden.craft.position.y + HEAD_TOP);
	});

	it('the Use again sets it down in front, on the street', () => {
		const { run, r } = lifted();
		const down = go(run, player({ use: [0] }), 2, r);
		expect(down.steps[0]!.carried?.kind).toBe('down');
		expect(down.run.mode?.carry).toBeUndefined();
		const c = down.run.cars!.find((x) => x.id === 0)!;
		expect(c.y).toBeCloseTo(0, 3);
		expect(c.z).toBeCloseTo(run.craft.position.z + t.hold, 1);
		expect(c.tilt).toBeUndefined();
		expect(c.health).toBe(DRIVE.classes.sedan.health);
		expect(useOffer(down.run, r)).toBe('lift');
	});

	it('a trigger held through the lift never hurls it; the next pull does', () => {
		const b = beside();
		const held = go(b.run, player({ use: [0], fire: () => true }), LIFT + 30, b.r);
		expect(held.run.mode?.carry).toBeDefined();
		expect(held.run.hurled).toBeUndefined();
		const pulled = go(held.run, player({ fire: (s) => s >= 2 }), PITCH + 3, b.r);
		expect(pulled.steps.find((s) => s.carried)?.carried?.kind).toBe('hurl');
		expect(pulled.run.mode?.carry).toBeUndefined();
		expect(pulled.run.hurled).toHaveLength(1);
	});

	it('hurled, it flies ahead and lands on the street a wreck: emptied, then its fuse lit', () => {
		const { run, r } = lifted();
		const from = run.cars![0]!;
		const out = go(
			run,
			player({ fire: (s) => s === 0 }),
			PITCH + Math.ceil(t.flightMs / STEP_MS) + 4,
			r
		);
		expect(out.steps.filter((s) => s.slammed)).toHaveLength(1);
		const c = out.run.cars!.find((x) => x.id === 0)!;
		expect(c.z - from.z).toBeGreaterThan(t.range);
		expect(c.z - from.z).toBeLessThan(t.range + 5);
		expect(c.y).toBeCloseTo(0, 3);
		expect(c.tilt).toBeUndefined();
		expect(c).toMatchObject({ health: 0, dead: true });
		expect(c.burning).toBeDefined();
		expect(out.run.hurled).toBeUndefined();
	});

	it('spirals through the air on the fixed step, its place on the flight (#2886)', () => {
		const { run, r } = lifted();
		const air = PITCH + Math.floor(t.flightMs / STEP_MS) - 4;
		const flown = go(run, player({ fire: (s) => s === 0 }), air, r).steps.filter(
			(s) => s.run.hurled?.length
		);
		expect(flown.length).toBeGreaterThan(50);
		const cars = flown.map((s) => s.run.cars!.find((c) => c.id === 0)!);
		for (let i = 1; i < cars.length; i++) {
			const [was, now] = [cars[i - 1]!, cars[i]!];
			expect(now.tilt!.roll - was.tilt!.roll).toBeCloseTo(
				(2 * Math.PI * CAR_THROW.turns * STEP_MS) / t.flightMs
			);
			// Straight at the aim: never off to a side.
			expect(now.x).toBeCloseTo(cars[0]!.x, 6);
			expect(now.z).toBeGreaterThan(was.z);
		}
	});

	it('burning already, it blows where it lands', () => {
		const { run, r } = lifted();
		const lit: Run = {
			...run,
			cars: run.cars!.map((c) => ({
				...c,
				health: 0,
				dead: true,
				burning: { until: run.clock + 60_000 }
			}))
		};
		const out = go(
			lit,
			player({ fire: (s) => s === 0 }),
			PITCH + Math.ceil(t.flightMs / STEP_MS) + 4,
			r
		);
		const blew = out.steps.filter((s) => s.carBlasts?.length);
		expect(blew).toHaveLength(1);
		expect(out.run.cars![0]!.blown).toBe(true);
	});

	it('a pull winds up first: over the head till it leaves the hand, with no jump there (#2843)', () => {
		const { run, r } = lifted();
		const out = go(run, player({ fire: (s) => s === 0 }), PITCH + 10, r);
		const left = out.steps.findIndex((s) => s.carried?.kind === 'hurl');
		expect(left).toBeGreaterThan(PITCH - 4);
		// Every step it moves no further than its flight's own speed takes it, and a little.
		const most = (Math.hypot(t.range, 4 * t.arc) / t.flightMs) * STEP_MS * 1.5;
		let was = carOf(run);
		out.steps.forEach((s, i) => {
			const c = carOf(s.run);
			expect(Math.hypot(c.x - was.x, c.y - was.y, c.z - was.z)).toBeLessThan(most);
			if (i < left) expect(c.y).toBeGreaterThan(s.run.craft.position.y + HEAD_TOP);
			was = c;
		});
	});

	it('a tap while it is still coming up is kept: it pitches once it is up', () => {
		const b = beside();
		const up = go(b.run, player({ use: [0], fire: (s) => s === 5 }), LIFT + PITCH, b.r);
		expect(up.steps.filter((s) => s.carried?.kind === 'hurl')).toHaveLength(1);
		expect(up.steps.slice(0, LIFT).some((s) => s.carried?.kind === 'hurl')).toBe(false);
	});

	it('the Use does not set it down once the pitch has begun', () => {
		const { run, r } = lifted();
		const out = go(run, player({ use: [5], fire: (s) => s === 0 }), PITCH + 2, r);
		expect(out.steps.map((s) => s.carried?.kind).filter(Boolean)).toEqual(['hurl']);
		expect(out.run.foot).toBeNull();
	});

	it('the release pushes the Battloid back a short way, opposite the throw, and it settles', () => {
		const { run, r } = lifted();
		const z0 = run.craft.position.z;
		const out = go(run, player({ fire: (s) => s === 0 }), PITCH + 120, r);
		const left = out.steps.findIndex((s) => s.carried?.kind === 'hurl');
		expect(out.steps[left - 1]!.run.craft.position.z).toBeCloseTo(z0, 3);
		expect(out.run.craft.position.z).toBeCloseTo(z0 - CAR_THROW.recoil, 2);
		expect(out.run.craft.position.x).toBeCloseTo(run.craft.position.x, 3);
		expect(out.run.craft.position.y).toBeCloseTo(run.craft.position.y, 3);
		// The throw is over: nothing of it is left on the machine.
		expect(out.run.mode!.threw).toBeUndefined();
		expect(out.run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	});

	it('a wall close behind stops the push', () => {
		const { run, r } = lifted();
		const back = run.craft.position.z - r.graze.radius - 0.3;
		const wall = box({ x: run.craft.position.x, y: 20, z: back - 5 }, { x: 40, y: 20, z: 5 });
		const walled: RunRules = { ...r, occluders: boxOccluders([wall]) };
		const out = go(run, player({ fire: (s) => s === 0 }), PITCH + 60, walled);
		expect(run.craft.position.z - out.run.craft.position.z).toBeLessThan(0.31);
	});

	it('back to Guardian with it overhead, it comes down in front, never on the machine', () => {
		const { run, r } = lifted();
		const input = { ...player({}), transform: () => true };
		const out = go(run, input, 2, r);
		expect(out.steps.find((s) => s.carried)?.carried?.kind).toBe('drop');
		const c = carOf(out.run);
		expect(c.y).toBeCloseTo(0, 3);
		expect(c.z - run.craft.position.z).toBeCloseTo(t.hold, 0);
	});

	/** The car lifted, a foe (a grunt by default) 30 m ahead in the way of a hurl. */
	function gruntAhead(role: Role = 'tactical', tier: Tier = 'grunt') {
		const { run, r, p } = lifted();
		const at = { x: p.x, y: p.y - 2, z: p.z + 30 };
		const foe: Lead = {
			id: 7,
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 1, z: 0, w: 0 },
			moving: false,
			health: createHealth(tier),
			role
		};
		return { run: { ...run, lead: foe, foeSerial: 7 } as Run, r, at };
	}
	const flown = PITCH + Math.ceil(t.flightMs / STEP_MS) + 4;

	it('a grunt in its way is struck down, the car coming down there', () => {
		const { run, r, at } = gruntAhead();
		const out = go(run, player({ fire: (s) => s === 0 }), flown, r);
		expect(isDown(out.run.lead!.health)).toBe(true);
		const c = out.run.cars![0]!;
		expect(Math.abs(c.z - at.z)).toBeLessThan(t.strike + 1);
		expect(c.y).toBeCloseTo(0, 3);
	});

	it("what it strikes is the hurler's, whoever's step it lands in (#2428)", () => {
		const { run, r } = gruntAhead();
		const up = go({ ...run, you: 'ada' }, player({ fire: (s) => s === 0 }), PITCH, r).run;
		expect(up.hurled).toHaveLength(1);
		const out = go({ ...up, you: 'ben' }, player({}), flown, r);
		expect(out.run.lead!.hitBy).toBe('ada');
	});

	for (const [role, tier] of [
		['tactical', 'grunt'],
		['officer', 'heavy'],
		['boss', 'leader'],
		['siege', 'siege']
	] as const)
		it(`takes the same off the ${role} whether or not it was hit before (#2712)`, () => {
			const { run, r } = gruntAhead(role, tier);
			const shielded: RunRules = { ...r, foeShields: FOE_SHIELDS };
			const vigour = ({ lead, clock }: Run) =>
				lead!.health.left +
				(lead!.shield ? shieldLeft(lead!.shield, clock, FOE_SHIELDS.shield) : 0);
			const taken = (from: Run) =>
				vigour(from) - vigour(go(from, player({ fire: (s) => s === 0 }), flown, shielded).run);
			const round = 0.125;
			const shot = applyHit(run, { victim: foeVictim(run, 0), damage: round }, shielded).run;
			expect(shot.lead!.shield).toBeTruthy();
			// A grunt dies of it either way: all it had left.
			const hit = taken(shot) + (role === 'tactical' ? round : 0);
			expect(hit).toBeGreaterThan(0);
			expect(taken(run)).toBeCloseTo(hit, 6);
		});
});

describe('the car as a shield (#2356)', () => {
	const round = (
		from: { x: number; y: number; z: number },
		to: { x: number; y: number; z: number }
	): RoamShot => ({
		from,
		to,
		travelMs: 100,
		lands: 'world',
		kind: 'pulse'
	});

	it('fire from ahead lands on the car, not the machine, until it is emptied', () => {
		const { run, r } = lifted();
		const at = run.craft.position;
		const ahead = round({ x: at.x, y: at.y, z: at.z + 200 }, { x: at.x, y: at.y, z: at.z - 20 });
		const behind = round({ x: at.x, y: at.y, z: at.z - 200 }, { x: at.x, y: at.y, z: at.z + 20 });
		const s = carSoaks(run, [ahead, behind], [], DEATH, r);
		expect(s.shots).toEqual([behind]);
		expect(s.struck).toHaveLength(1);
		const hp = DRIVE.classes.sedan.health;
		expect(s.run.cars![0]!.health).toBeCloseTo(hp - t.round);
		// Enough of it empties the car; after that it soaks nothing.
		const many = Array.from({ length: Math.ceil(hp / t.round) + 3 }, () => ahead);
		const e = carSoaks(run, many, [], DEATH, r);
		expect(e.shots).toHaveLength(3);
		expect(e.run.cars![0]).toMatchObject({ health: 0, dead: true });
		expect(e.struck.at(-1)?.died).toBe(true);
		expect(carSoaks(e.run, [ahead], [], DEATH, r).shots).toEqual([ahead]);
	});

	it("a round that would miss the machine is not the car's", () => {
		const { run, r } = lifted();
		const at = run.craft.position;
		const wide = round(
			{ x: at.x + 60, y: at.y, z: at.z + 200 },
			{ x: at.x + 60, y: at.y, z: at.z - 20 }
		);
		expect(carSoaks(run, [wide], [], DEATH, r).struck).toHaveLength(0);
	});
});
