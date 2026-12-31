// What the Cyclone's rider does (#4085), read off rides core steps itself.
import { describe, expect, it } from 'vitest';
import {
	boardCar,
	BRAKE_SLIDE,
	cycloneAt,
	DRIVE,
	STILL,
	stepDrive,
	type Drive,
	type DriveTuning
} from '../../core/drive';
import { box } from '../../core/collision/proxy';
import { STEP_MS } from '../../core/loop';
import { GAS } from '../../core/drive/gasButton.checks';
import { createRideLook, pickRidePose, RIDE_LOOK, springAt } from './rideLook';

const street = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
const world = { near: () => [street] };
const bike = cycloneAt(0, { x: 0, y: 0, z: 0 }, 0);
const tuning: DriveTuning = { ...DRIVE, slide: BRAKE_SLIDE };
type Hands = Parameters<typeof stepDrive>[2];

const rider = () => {
	const look = createRideLook();
	let drive: Drive = boardCar({ car: bike, runs: true }, undefined);
	let clock = 0;
	const frame = () => look(drive, clock)!;
	return {
		frame,
		look,
		get drive() {
			return drive;
		},
		set(more: Partial<Drive>) {
			drive = { ...drive, ...more };
		},
		/** Core's steps with these hands; each frame's look. */
		go(hands: Partial<Hands>, seconds: number) {
			const seen = [];
			for (let i = 0; i < seconds * 60; i++) {
				drive = stepDrive(drive, bike, { ...STILL, ...hands }, world, STEP_MS, tuning).drive;
				clock += STEP_MS;
				seen.push(frame());
			}
			return seen;
		},
		/** The view's clock alone, core as it stands. */
		wait(ms: number) {
			const seen = [];
			for (let t = 0; t < ms; t += STEP_MS) {
				clock += STEP_MS;
				seen.push(frame());
			}
			return seen;
		}
	};
};
const last = <T>(all: readonly T[]) => all[all.length - 1]!;

describe('the rider, as core has the ride (#4085)', () => {
	it('tucks flat out and sits up to brake', () => {
		const r = rider();
		expect(last(r.go(GAS, 7)).pose.tuck).toBeGreaterThan(0.9);
		const brakes = last(r.go({ forward: -1 }, 0.5)).pose;
		expect(brakes.sit).toBeGreaterThan(0.8);
		expect(brakes.tuck).toBeLessThan(0.2);
	});

	it.each([
		['right', 1],
		['left', -1]
	])('puts its %s knee down in a fast hard corner, and only leans in a gentle one', (_, side) => {
		const r = rider();
		r.go(GAS, 5);
		const gentle = last(r.go({ ...GAS, right: 0.2 * side }, 1));
		expect(Math.abs(gentle.pose.hang)).toBeLessThan(0.05);
		expect(Math.abs(r.drive.roll)).toBeGreaterThan(0.1);
		const hard = last(r.go({ ...GAS, right: side }, 1));
		expect(hard.pose.hang * side).toBeGreaterThan(0.95);
		// Drawn over the same way as core's lean, further.
		expect(Math.sign(hard.roll)).toBe(Math.sign(r.drive.roll));
		expect(Math.abs(hard.roll)).toBeCloseTo(RIDE_LOOK.over, 1);
	});

	it('swings across from one knee to the other with no jump', () => {
		const r = rider();
		r.go({ ...GAS, right: 1 }, 5);
		const across = r.go({ ...GAS, right: -1 }, 1.2).map((l) => l.pose.hang);
		expect(across[0]).toBeGreaterThan(0.9);
		expect(last(across)).toBeLessThan(-0.95);
		across.slice(1).forEach((h, i) => expect(Math.abs(h - across[i]!)).toBeLessThan(0.16));
	});

	it('leans round a slow corner with both knees up', () => {
		const r = rider();
		r.go(GAS, 0.8);
		expect(Math.hypot(r.drive.vx, r.drive.vz)).toBeLessThan(17);
		expect(Math.abs(last(r.go({ right: 1 }, 0.4)).pose.hang)).toBeLessThan(0.02);
	});

	it('skims its inside boot in a slide, knee up, and leaves it down where it stops', () => {
		const r = rider();
		r.go(GAS, 3);
		const slide = r.go({ forward: -1, right: 1 }, 0.4);
		expect(r.drive.slide).toBeDefined();
		expect(last(slide).pose.foot).toBeGreaterThan(0.9);
		expect(last(slide).pose.slide).toBeGreaterThan(0.8);
		expect(Math.abs(last(slide).pose.hang)).toBeLessThan(0.05);
		const stopped = last(r.go({ forward: -1, right: 1 }, 2));
		expect(stopped.pose.foot).toBeGreaterThan(0.95);
		expect(stopped.pose.slide).toBeLessThan(0.05);
	});

	it('stands on its left foot at a stop, tilted to it, and lifts it to ride off', () => {
		const r = rider();
		const stood = last(r.wait(800));
		expect(stood.pose.foot).toBeLessThan(-0.95);
		// + is its right side up: over to its left.
		expect(stood.roll).toBeCloseTo(RIDE_LOOK.tilt, 2);
		expect(Math.abs(last(r.go(GAS, 0.8)).pose.foot)).toBeLessThan(0.02);
	});

	it('rises in the air, and lands softly off a bump and hard off a ramp', () => {
		const r = rider();
		r.go(GAS, 2);
		const down = (speed: number) => {
			r.set({ air: true });
			expect(last(r.wait(400)).pose.rise).toBeGreaterThan(0.9);
			r.set({ air: undefined as never });
			r.look.landed(speed);
			const all = r.wait(900).map((l) => l.pose);
			expect(last(all).squash).toBe(0);
			expect(last(all).fold).toBe(0);
			return {
				squash: Math.max(...all.map((p) => p.squash)),
				fold: Math.max(...all.map((p) => p.fold))
			};
		};
		const [bump, ramp] = [down(3), down(11)];
		expect(bump.squash).toBeGreaterThan(0.025);
		expect(ramp.squash).toBeGreaterThan(2.5 * bump.squash);
		expect(ramp.fold).toBeGreaterThan(2.5 * bump.fold);
	});

	it('sits still for a wheelie, and as it starts to change', () => {
		const r = rider();
		r.go(GAS, 7);
		r.set({ wheelie: 0.4 });
		expect(last(r.wait(1500)).pose.tuck).toBeLessThan(0.01);
		r.set({ wheelie: 0 });
		expect(last(r.wait(1500)).pose.tuck).toBeGreaterThan(0.9);
		r.set({ armour: { k: 0.12 } as Drive['armour'] & object });
		expect(r.frame().pose.tuck).toBe(0);
	});

	it('starts afresh with a new run, and is nothing with nobody on it', () => {
		const r = rider();
		r.go({ ...GAS, right: 1 }, 5);
		expect(r.look(r.drive, 0)!.pose.hang).toBe(0);
		expect(r.look(null, 10)).toBeNull();
	});

	it('goes down fast and comes back past level', () => {
		expect([springAt(0), springAt(1)]).toEqual([0, 0]);
		const all = Array.from({ length: 99 }, (_, i) => springAt((i + 1) / 100));
		expect(Math.max(...all)).toBeCloseTo(1, 1);
		expect(Math.min(...all)).toBeLessThan(-0.03);
	});

	it('is on unless switched off', () => {
		expect(pickRidePose('')).toBe(true);
		expect(pickRidePose('?ridepose=off')).toBe(false);
	});
});
