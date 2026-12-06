import { expect, it } from 'vitest';
import { chaseCamera, interpolatePose } from './chase';
import { defaultTuning, rotateVector, type FlightState } from '../flight/model';
import { createArcadeModel } from '../flight/arcade';

const start: FlightState = {
	position: { x: 0, y: 0, z: 0 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 100
};
const end = { ...start, position: { x: 4, y: 0, z: 0 }, orientation: { x: 0, y: 1, z: 0, w: 0 } };

it('interpolates the same simulation pair on successive display frames', () => {
	expect(interpolatePose(start, end, 0)).toEqual(start);
	expect(interpolatePose(start, end, 0.25).position.x).toBe(1);
	const midpoint = interpolatePose(start, end, 0.5);
	expect(midpoint.position.x).toBe(2);
	expect(midpoint.orientation.y).toBeCloseTo(Math.SQRT1_2);
	expect(midpoint.orientation.w).toBeCloseTo(Math.SQRT1_2);
});

it('takes the short arc across equivalent quaternion signs', () => {
	const negative = { ...start, orientation: { x: 0, y: 0, z: 0, w: -1 } };
	expect(interpolatePose(start, negative, 0.5).orientation.w).toBe(1);
});

it('resets behind an inverted pilot using the local vertical', () => {
	const pose = { ...start, orientation: { x: 0, y: 0, z: 1, w: 0 } };
	const view = chaseCamera(pose, null, 0, 0.12);
	expect(view.eye).toEqual({ x: 0, y: -8, z: -32 });
	expect(view.up.y).toBe(-1);
	expect(view.target).toEqual(pose.position);
});

it('follows a vertical nose without substituting world up', () => {
	const pose = { ...start, orientation: { x: -Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 } };
	const view = chaseCamera(pose, null, 0, 0.12);
	expect(view.eye.y).toBeCloseTo(-32);
	expect(view.eye.z).toBeCloseTo(-8);
	expect(view.up.z).toBeCloseTo(-1);
});

it('damps the chase offset equally at 30 and 120 display frames per second', () => {
	function atRate(rate: number) {
		let view = chaseCamera(start, null, 0, 0.12);
		for (let i = 0; i < rate / 10; i++) view = chaseCamera(end, view, 1000 / rate, 0.12);
		return view.eye;
	}
	const slow = atRate(30);
	const fast = atRate(120);
	expect(slow.z).toBeGreaterThan(-32);
	expect(slow.z).toBeLessThan(32);
	expect(slow.z).toBeCloseTo(fast.z, 8);
	expect(slow.x).toBeCloseTo(fast.x, 8);
});

it.each([
	[1, 0, 0, 'model'],
	[-1, 0, 0, 'model'],
	[1, 1, 1, 'model'],
	[-1, 1, -1, 'model'],
	[0, 0, 1, 'world'],
	[1, 0, 0, 'world'],
	[1, 1, 1, 'world'],
	[-1, 1, -1, 'world']
] as const)(
	'keeps the entire fighter in frame at full rates for pitch %s yaw %s roll %s, rolling the %s',
	(pitch, yaw, roll, mode) => {
		const fly = createArcadeModel({
			...defaultTuning,
			pitchRate: 240,
			yawRate: 240,
			rollRate: 360
		});
		const dt = 1000 / 60;
		let pose = start;
		let view = chaseCamera(start, null, 0, 0.5, mode);
		for (let i = 0; i < 240; i++) {
			pose = fly(pose, { pitch, yaw, roll, boost: true, throttle: 1 }, dt);
			view = chaseCamera(pose, view, dt, 0.5, mode);
			const ship = [
				pose.position.x - view.eye.x,
				pose.position.y - view.eye.y,
				pose.position.z - view.eye.z
			] as const;
			const look = [
				view.target.x - view.eye.x,
				view.target.y - view.eye.y,
				view.target.z - view.eye.z
			] as const;
			const distance = Math.hypot(...ship);
			const cosAngle =
				(ship[0] * look[0] + ship[1] * look[1] + ship[2] * look[2]) /
				(distance * Math.hypot(...look));
			const shipCenterAngle = Math.acos(Math.min(1, cosAngle));
			// A 8.2 m radius encloses the fighter including its wing tips and engine outlets.
			expect(shipCenterAngle + Math.asin(8.2 / distance)).toBeLessThan(0.83 / 2);
		}
	}
);

it('rolling the model: keeps the lens aimed at the fuselage and the eye steady through a pure roll', () => {
	const view = chaseCamera(start, null, 0, 0.12, 'model');
	let rolling = view;
	for (let i = 1; i <= 60; i++) {
		const angle = (i * Math.PI) / 60;
		rolling = chaseCamera(
			{ ...start, orientation: { x: 0, y: 0, z: Math.sin(angle), w: Math.cos(angle) } },
			rolling,
			1000 / 60,
			0.12,
			'model'
		);
		expect(rolling.eye).toEqual(view.eye);
		expect(rolling.target).toEqual(start.position);
		expect(rolling.up).toEqual(view.up);
	}
});

it('rolling the world: banks the camera with the fighter through a pure roll', () => {
	let view = chaseCamera(start, null, 0, 0.12, 'world');
	for (let i = 1; i <= 60; i++) {
		const angle = (i * Math.PI) / 60;
		const orientation = { x: 0, y: 0, z: Math.sin(angle), w: Math.cos(angle) };
		view = chaseCamera({ ...start, orientation }, view, 1000 / 60, 0.12, 'world');
		const craftUp = rotateVector(orientation, { x: 0, y: 1, z: 0 });
		expect(view.up.x).toBeCloseTo(craftUp.x, 10);
		expect(view.up.y).toBeCloseTo(craftUp.y, 10);
		expect(view.up.z).toBeCloseTo(craftUp.z, 10);
		// The eye rides the same seat above and behind, in the craft's frame.
		expect(view.eye.x).toBeCloseTo(8 * craftUp.x, 10);
		expect(view.eye.y).toBeCloseTo(8 * craftUp.y, 10);
		expect(view.eye.z).toBeCloseTo(-32, 10);
		expect(view.target).toEqual(start.position);
	}
});

it('rolling the world: keeps the up vector square to the lagging boom through a pitch', () => {
	const fly = createArcadeModel(defaultTuning);
	let pose = start;
	let view = chaseCamera(start, null, 0, 0.12, 'world');
	for (let i = 0; i < 60; i++) {
		pose = fly(pose, { pitch: 1, yaw: 0, roll: 1, boost: false, throttle: 0.5 }, 1000 / 60);
		view = chaseCamera(pose, view, 1000 / 60, 0.12, 'world');
		const forward = rotateVector(view.boomOrientation, { x: 0, y: 0, z: 1 });
		const { up } = view;
		expect(Math.hypot(up.x, up.y, up.z)).toBeCloseTo(1, 10);
		expect(up.x * forward.x + up.y * forward.y + up.z * forward.z).toBeCloseTo(0, 10);
		const craftUp = rotateVector(pose.orientation, { x: 0, y: 1, z: 0 });
		expect(up.x * craftUp.x + up.y * craftUp.y + up.z * craftUp.z).toBeGreaterThan(0.95);
	}
});

it('rolling the world: picks up level from a scripted camera with no jump', () => {
	const handoff = {
		eye: { x: 0, y: 8, z: -32 },
		target: start.position,
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: start.orientation
	};
	const view = chaseCamera(start, handoff, 1000 / 60, 0.12, 'world');
	expect(view.eye).toEqual(handoff.eye);
	expect(view.up).toEqual(handoff.up);
});
