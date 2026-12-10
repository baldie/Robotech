import { describe, expect, it } from 'vitest';
import type { FlightState } from '../flight/model';
import { add, dot, length, scale, sub, type Vec3 } from '../math';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { lookRotation } from '../mission/sequencer';
import type { ChaseView } from './chase';
import {
	AIM_SECONDS,
	EASE_SECONDS,
	FRAME_OUT,
	heldView,
	holdEye,
	MAX_ZOOM,
	NEAR,
	startHold,
	ZOOM_SECONDS
} from './hold';

const { breach: SDF1_BREACH } = NEW_SDF1_LAYOUT;

const { center: C, normal: N, up: U } = SDF1_BREACH;
const at = (out: number, across = 0): Vec3 => add(add(C, scale(N, out)), { x: 0, y: 0, z: across });
const view = (eye: Vec3, target = at(-50)): ChaseView => ({
	eye,
	target,
	up: { x: 0, y: 0.8, z: 0.6 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
});
const out = (p: Vec3) => dot(sub(p, C), N);
/** A fighter `out` metres in front, flying straight in at `speed`. */
const inbound = (o: number, speed = 120, across = 0): FlightState => ({
	position: at(o, across),
	orientation: lookRotation(scale(N, -1)),
	speed
});

describe('the camera stays in space for the arrival (#343)', () => {
	it('starts exactly where the chase eye was: no jump', () => {
		const v = view(at(632));
		const hold = startHold(v, inbound(600), SDF1_BREACH, 5000);
		expect(heldView(v, SDF1_BREACH, hold, 5000).eye).toEqual(v.eye);
	});

	it('leaves at the chase’s own speed, then slows steadily to rest: no snap', () => {
		const hold = startHold(view(at(632)), inbound(600), SDF1_BREACH, 0);
		const dt = 1000 / 60;
		const first = length(sub(holdEye(hold, dt), holdEye(hold, 0))) / (dt / 1000);
		expect(first).toBeCloseTo(120, -0.5);
		let lastSpeed = Infinity;
		for (let ms = dt; ms < (EASE_SECONDS + 1) * 1000; ms += dt) {
			const speed = length(sub(holdEye(hold, ms), holdEye(hold, ms - dt))) / (dt / 1000);
			expect(speed).toBeLessThanOrEqual(lastSpeed + 1e-6);
			// No step loses more than a few m/s: an ease, not a brake.
			if (lastSpeed !== Infinity) expect(lastSpeed - speed).toBeLessThan(2);
			lastSpeed = speed;
		}
		expect(lastSpeed).toBe(0);
	});

	it('comes to rest in space and stays there, whatever the fighter does next', () => {
		const v = view(at(632));
		const hold = startHold(v, inbound(600), SDF1_BREACH, 0);
		expect(hold.seconds).toBeCloseTo(EASE_SECONDS, 6);
		const rest = holdEye(hold, EASE_SECONDS * 1000);
		expect(out(rest)).toBeCloseTo(632 - 120, 3);
		for (const later of [EASE_SECONDS * 1000 + 1, 8000, 60_000]) {
			expect(holdEye(hold, later)).toEqual(rest);
		}
	});

	it('glides no nearer than NEAR when the fighter is taken close in, fast', () => {
		const v = view(at(400));
		const hold = startHold(v, inbound(368, 320), SDF1_BREACH, 0);
		expect(out(holdEye(hold, 10_000))).toBeCloseTo(NEAR, 3);
		expect(hold.seconds).toBeGreaterThan(0);
	});

	it('never carries the eye through the plane, however close it starts', () => {
		for (const start of [200, 60, 32, 10, 1]) {
			const hold = startHold(view(at(start)), inbound(start - 32, 320), SDF1_BREACH, 0);
			const rest = out(holdEye(hold, 10_000));
			expect(rest).toBeGreaterThan(0);
			expect(rest).toBeGreaterThanOrEqual(start * 0.7 - 1e-9);
		}
	});

	it('slides the aim from the fighter onto the hole, and the up onto the hull’s', () => {
		const fighter = at(300);
		const v = view(at(632), fighter);
		const hold = startHold(v, inbound(600), SDF1_BREACH, 0);
		expect(heldView(v, SDF1_BREACH, hold, 0).target).toEqual(fighter);
		const half = heldView(v, SDF1_BREACH, hold, (AIM_SECONDS * 1000) / 2);
		expect(out(half.target)).toBeGreaterThan(0);
		expect(out(half.target)).toBeLessThan(300);
		const settled = heldView(v, SDF1_BREACH, hold, AIM_SECONDS * 1000 + 1);
		expect(length(sub(settled.target, C))).toBeLessThan(1e-9);
		expect(length(sub(settled.up, U))).toBeLessThan(1e-9);
	});

	it('closes the lens in smoothly, to frame the hole as if from FRAME_OUT', () => {
		const v = view(at(632));
		const hold = startHold(v, inbound(600), SDF1_BREACH, 0);
		expect(heldView(v, SDF1_BREACH, hold, 0).zoom).toBe(1);
		let last = 1;
		for (let ms = 100; ms <= ZOOM_SECONDS * 1000; ms += 100) {
			const zoom = heldView(v, SDF1_BREACH, hold, ms).zoom!;
			expect(zoom).toBeGreaterThanOrEqual(last);
			expect(zoom - last).toBeLessThan(0.1);
			last = zoom;
		}
		const rest = length(sub(holdEye(hold, 10_000), C));
		expect(last).toBeCloseTo(Math.min(MAX_ZOOM, rest / FRAME_OUT), 6);
		expect(last).toBeGreaterThan(1.5);
		// Close in, it never zooms out.
		const near = startHold(view(at(120)), inbound(88), SDF1_BREACH, 0);
		expect(near.zoom).toBe(1);
	});

	it('stops where it is for a fighter with no speed', () => {
		const v = view(at(300));
		const hold = startHold(v, inbound(268, 0), SDF1_BREACH, 0);
		expect(holdEye(hold, 3000)).toEqual(v.eye);
	});
});
