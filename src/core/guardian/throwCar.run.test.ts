/**
 * Picking up and throwing a car in the run (#702): beside #704's flip on the
 * same button. A car squarely in front is picked up, one beside the machine
 * is flipped; held, the button throws it; it comes down a wreck; moving
 * cancels it at any point; and with it off, the button is as it was.
 */
import { describe, expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	carInHand,
	coverNow,
	createRun,
	liftNow,
	stepRun,
	thrownCars,
	throwReady,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { defaultFlipTuning } from './flipCar';
import { defaultGuardianTuning, stepGuardian } from './guardian';
import { createHealth } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { defaultThrowTuning, liftPhase } from './throwCar';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(cars: readonly Placement[], lift = true): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		cars: { placements: cars, tuning: defaultFlipTuning },
		lift: lift ? { cars, tuning: defaultThrowTuning } : null
	};
}

/** G on the `g` steps, the trigger on `fire`, the stick forward on `walk`, Battloid's hold on step 0. */
function player(script: { g?: number[]; fire?: number[]; walk?: number[]; stand?: boolean }) {
	let step = -1;
	let held = 0;
	return {
		launch: () => false,
		intent: () => {
			step++;
			const pitch = script.walk?.includes(step) ? -1 : 0;
			return { pitch, yaw: 0, roll: 0, throttle: 0.5, boost: false };
		},
		transform: () => false,
		hold: () => !!script.stand && held++ === 0,
		exit: () => script.g?.includes(step) ?? false,
		fire: () => script.fire?.includes(step) ?? false,
		foot: () => onFootCode.STAND_STILL
	} satisfies RunInput;
}

const go = (run: Run, input: RunInput, n: number, r: RunRules) => {
	let exited = 0;
	let letGo = 0;
	let gun = 0;
	for (let i = 0; i < n; i++) {
		const s = stepRun(run, input, r);
		run = s.run;
		if (s.foot?.exited) exited++;
		if (s.hurled?.letGo) letGo++;
		gun += s.gun?.shots.length ?? 0;
	}
	return { run, exited, letGo, gun };
};

const steps = (ms: number) => Math.ceil(ms / STEP_MS);
const t = defaultThrowTuning;
const upMs = t.braceMs + t.gripMs + t.liftMs;

/** A Battloid stood on the street, a coupe 7 m ahead of its nose, and one ahead and off to its right. */
function stood() {
	const bare = rules([]);
	const up = go(createRun(bare, 'deck'), player({ stand: true }), 60 * 8, bare).run;
	expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	const p = up.craft.position;
	const car = (x: number, z: number): Placement => ({
		item: 'car4/coupe',
		x,
		y: 0,
		z,
		yaw: Math.PI / 2,
		scale: 1,
		prop: -1
	});
	const ahead = car(p.x, p.z + 7);
	const beside = car(p.x + 5, p.z + 3);
	return { run: up, ahead, beside };
}

describe('a Battloid picks up a car and throws it (#702)', () => {
	it('facing a car squarely, Use picks it up; beside one, Use flips it (#704)', () => {
		const { run, ahead, beside } = stood();
		expect(liftNow(run, rules([ahead]))).toBe(0);
		expect(liftNow(run, rules([beside]))).toBeNull();
		expect(coverNow(run, rules([beside]))).toBe('flip');
		// The press on a car in front picks it up, not flips it.
		const r = rules([ahead]);
		const out = go(run, player({ g: [0] }), 5, r).run;
		expect(out.mode?.lift).toMatchObject({ car: 0 });
		expect(out.flips ?? []).toEqual([]);
	});

	it('it braces on its knee, comes up with the car, and the button then throws it', () => {
		const { run, ahead } = stood();
		const r = rules([ahead]);
		const bracing = go(run, player({ g: [0] }), steps(t.braceMs), r).run;
		expect(bracing.mode?.crouch ?? 0).toBeGreaterThan(0.5);
		const up = go(bracing, player({}), steps(upMs - t.braceMs) + 2, r).run;
		expect(throwReady(up, r)).toBe(true);
		expect(carInHand(up, r)!.pose.centre.y).toBeGreaterThan(up.craft.position.y);
		// Nothing else is offered meanwhile: no pick-up, no flip, no Get out.
		expect(liftNow(up, r)).toBeNull();
		const thrown = go(up, player({ g: [0] }), steps(t.windMs) + 2, r);
		expect(thrown.letGo).toBe(1);
		expect(thrown.exited).toBe(0);
		expect(thrown.run.thrown).toHaveLength(1);
		// It flies, and comes down a wreck down the street, where it stays.
		const down = go(thrown.run, player({}), 60 * 6, r).run;
		const [lying] = thrownCars(down, r);
		expect(lying!.pose.flat).toBeLessThan(1);
		expect(lying!.pose.centre.z - run.craft.position.z).toBeGreaterThan(20);
		expect(down.mode?.lift).toBeUndefined();
		// Gone from the street: it is never offered again.
		expect(liftNow(down, r)).toBeNull();
		expect(coverNow(down, r)).not.toBe('flip');
	});

	it("it is thrown down the gun's line from the camera, past a post beside the lens", () => {
		const { run, ahead } = stood();
		const p = run.craft.position;
		// The chase camera 14 m behind, a lamp post 3 m in front of it.
		const post = box({ x: p.x, y: 5, z: p.z - 11 }, { x: 0.3, y: 5, z: 0.3 });
		const base = rules([ahead]);
		const r: RunRules = {
			...base,
			guardian: {
				...base.guardian!,
				ground: [street, post],
				aim: (craft) => ({
					origin: { x: craft.position.x, y: craft.position.y + 2, z: craft.position.z - 14 },
					direction: { x: 0, y: 0, z: 1 }
				})
			}
		};
		const up = go(run, player({ g: [0] }), steps(upMs) + 2, r).run;
		const thrown = go(up, player({ g: [0] }), steps(t.windMs) + 60 * 6, r).run;
		const [lying] = thrownCars(thrown, r);
		expect(lying!.pose.centre.z - p.z).toBeGreaterThan(30);
	});

	it('thrown at a pod, it strikes it like a heavy round and lands a wreck at its feet', () => {
		const { run, ahead } = stood();
		const r = rules([ahead]);
		const up = go(run, player({ g: [0] }), steps(upMs) + 2, r).run;
		const c = up.craft.position;
		const at = { x: c.x + 3, y: 6, z: c.z + 60 };
		const pod: Lead = {
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: false,
			health: createHealth('grunt')
		};
		let next: Run = { ...up, lead: pod };
		let struck = 0;
		const events: string[] = [];
		const input = player({ g: [0] });
		for (let i = 0; i < 60 * 5; i++) {
			const s = stepRun(next, input, r);
			next = s.run;
			struck += s.hurled?.struck.length ?? 0;
			events.push(...(s.hurled?.events ?? []).map(String));
		}
		expect(struck).toBe(1);
		expect(next.lead!.health.left).toBeCloseTo(6 - t.damage, 6);
		expect(events).toContain('smoking');
		const [lying] = thrownCars(next, r);
		expect(lying!.pose.flat).toBeLessThan(1);
		expect(Math.hypot(lying!.pose.centre.x - at.x, lying!.pose.centre.z - at.z)).toBeLessThan(15);
	});

	it('held, the trigger throws it, and the gun holds its fire for the throw', () => {
		const { run, ahead } = stood();
		const r = rules([ahead]);
		const up = go(run, player({ g: [0] }), steps(upMs) + 2, r).run;
		const fired = go(up, player({ fire: [0, 1, 2, 3, 4] }), 5, r);
		expect(fired.gun).toBe(0);
		expect(liftPhase(fired.run.mode!.lift!, t)).toBe('wind');
	});

	it('moving mid-lift cancels it: the car is let go and falls, and it can walk at once', () => {
		const { run, ahead } = stood();
		const r = rules([ahead]);
		const rising = go(run, player({ g: [0] }), steps(t.braceMs + t.gripMs + 400), r).run;
		expect(liftPhase(rising.mode!.lift!, t)).toBe('lift');
		const moved = go(rising, player({ walk: [0, 1, 2] }), 3, r);
		expect(moved.run.mode?.lift).toBeUndefined();
		expect(moved.letGo).toBe(1);
		const z = moved.run.craft.position.z;
		const walked = go(moved.run, player({ walk: Array.from({ length: 60 }, (_, i) => i) }), 60, r);
		expect(walked.run.craft.position.z).toBeGreaterThan(z + 1);
	});

	it('moving while bracing, before the hand closes, leaves the car where it was', () => {
		const { run, ahead } = stood();
		const r = rules([ahead]);
		const bracing = go(run, player({ g: [0] }), 10, r).run;
		const moved = go(bracing, player({ walk: [0] }), 1, r);
		expect(moved.run.mode?.lift).toBeUndefined();
		expect(moved.letGo).toBe(0);
		expect(moved.run.thrown ?? []).toEqual([]);
	});

	it('off (Options > Experimental), Use is what it was: Flip car on a car in front', () => {
		const { run, ahead } = stood();
		const off = rules([ahead], false);
		expect(liftNow(run, off)).toBeNull();
		expect(coverNow(run, off)).toBe('flip');
		const out = go(run, player({ g: [0] }), 5, off).run;
		expect(out.mode?.lift).toBeUndefined();
		expect(out.flips).toHaveLength(1);
	});
});
