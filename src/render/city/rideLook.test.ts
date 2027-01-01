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
import { createRideLook, pickPushOff, pickRidePose, RIDE_LOOK, springAt } from './rideLook';
import { RIDE } from './ridePose';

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

	it('puts its tilt on a foot away as fast as the pose goes, as it changes into armour (#4158)', () => {
		const r = rider();
		const stood = last(r.wait(800));
		expect(stood.roll).toBeCloseTo(RIDE_LOOK.tilt, 2);
		r.set({ armour: { k: 0.12 } as Drive['armour'] & object });
		const changing = r.frame();
		expect(Math.abs(changing.pose.foot)).toBeLessThan(1e-6);
		expect(Math.abs(changing.roll)).toBeLessThan(1e-6);
		// Half way in, between: never more than the tilt it stood with.
		r.set({ armour: { k: 0.03 } as Drive['armour'] & object });
		const early = r.frame();
		expect(Math.abs(early.roll)).toBeLessThan(stood.roll);
		expect(Math.abs(early.roll)).toBeGreaterThan(0);
	});

	it('pushes off with both feet from a full stop, and has them up again within the first second (#4086)', () => {
		const r = rider();
		r.wait(500);
		const off = r.go(GAS, 1).map((l) => l.pose);
		expect(Math.max(...off.map((p) => p.push))).toBeGreaterThan(0.9);
		expect(off.findIndex((p) => p.push > 0.5)).toBeLessThan(6);
		expect(last(off).push).toBeLessThan(0.01);
		expect(Math.abs(last(off).foot)).toBeLessThan(0.02);
	});

	it('has the feet up sooner the faster it picks up', () => {
		const frames = (gas: number) => {
			const r = rider();
			const all = [];
			for (let t = 0, v = 0; t < 240; t++) {
				r.set({ vz: (v += gas / 60), gas: 1 });
				all.push(last(r.wait(STEP_MS)).pose.push);
			}
			return all.filter((p) => p > 0.3).length;
		};
		expect(frames(13)).toBeGreaterThan(8);
		expect(frames(13)).toBeLessThan(frames(4));
	});

	it('never pushes when it slowed down and speeds up again, rolls back, or is switched off', () => {
		const pushed = (all: readonly { pose: { push: number } }[]) =>
			Math.max(...all.map((l) => l.pose.push));
		const r = rider();
		r.go(GAS, 2);
		while (Math.hypot(r.drive.vx, r.drive.vz) > 1.5) r.go({ forward: -1 }, 1 / 60);
		expect(pushed(r.go(GAS, 1.5))).toBe(0);
		const back = rider();
		expect(pushed(back.go({ forward: -1 }, 1))).toBe(0);
		expect(pushed(rider().wait(1000))).toBe(0);
		const look = createRideLook({ pushes: false });
		const from = rider();
		let most = 0;
		for (let t = 0; t < 60; t++) {
			from.go(GAS, 1 / 60);
			most = Math.max(most, look(from.drive, t * STEP_MS)!.pose.push);
		}
		expect(most).toBe(0);
		expect([pickPushOff(''), pickPushOff('?pushoff=off')]).toEqual([true, false]);
	});

	it.each([-1, 1] as const)('swings on from side %i, sooner riding off', (side) => {
		const frames = (hands: Partial<Hands>) => {
			const r = rider();
			r.look.gotOn(side);
			const all = r.go(hands, 1).map((l) => l.pose);
			expect(all[0]!.beside).toBeGreaterThan(0.9);
			expect(all[0]!.side).toBe(side);
			expect(last(all).beside).toBe(0);
			return all.filter((p) => p.beside > 0).length;
		};
		const still = frames({});
		expect(still).toBeLessThan(32);
		expect(frames(GAS)).toBeLessThan(still - 4);
	});

	it('swings off to where they stand, and lets them go at once when they are gone', () => {
		const off = (feet: (i: number) => { x: number; y: number; z: number }) => {
			const r = rider();
			r.wait(500);
			r.look.gotOff();
			const all = [];
			for (let i = 1; i < 60; i++) {
				const l = r.look.leaving(500 + i * STEP_MS, bike, feet(i));
				if (!l) break;
				all.push(l.pose);
			}
			return all;
		};
		const stands = off(() => ({ x: -0.75, y: 0, z: 0.12 }));
		expect(stands.length).toBeGreaterThan(15);
		expect(last(stands).beside).toBeGreaterThan(0.9);
		expect(RIDE.mount.out + last(stands).out).toBeCloseTo(0.75, 1);
		expect(last(stands).side).toBe(-1);
		// Its other side, where a wall keeps them off their own.
		const far = last(off(() => ({ x: 0.75, y: 0, z: 0.12 })));
		expect([far.side, far.beside > 0.9]).toEqual([1, true]);
		expect(off((i) => ({ x: -0.75 - i * 0.1, y: 0, z: 0.12 })).length).toBeLessThan(11);
		// Set down past an end of it, there is no leg to swing.
		expect(off(() => ({ x: 0, y: 0, z: -1.7 }))).toEqual([]);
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
