import { describe, expect, it } from 'vitest';
import {
	BOOM_CLIP,
	boxCaster,
	chaseCamera,
	clipBoom,
	interpolatePose,
	pickCamClip,
	type BoomCast,
	type ChaseView
} from './chase';
import { box, raycast } from '../collision/proxy';
import { defaultTuning, type FlightState } from '../flight/model';
import { rotateVector } from '../math';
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
	[0, 0, 1],
	[1, 0, 0],
	[-1, 0, 0],
	[1, 1, 1],
	[-1, 1, -1]
] as const)(
	'keeps the entire fighter in frame at full rates for pitch %s yaw %s roll %s',
	(pitch, yaw, roll) => {
		const fly = createArcadeModel({
			...defaultTuning,
			pitchRate: 240,
			yawRate: 240,
			rollRate: 360
		});
		const dt = 1000 / 60;
		let pose = start;
		let view = chaseCamera(start, null, 0, 0.5);
		for (let i = 0; i < 240; i++) {
			pose = fly(pose, { pitch, yaw, roll, boost: true, throttle: 1 }, dt);
			view = chaseCamera(pose, view, dt, 0.5);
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

it('rolling the world: banks the camera with the fighter through a pure roll', () => {
	let view = chaseCamera(start, null, 0, 0.12);
	for (let i = 1; i <= 60; i++) {
		const angle = (i * Math.PI) / 60;
		const orientation = { x: 0, y: 0, z: Math.sin(angle), w: Math.cos(angle) };
		view = chaseCamera({ ...start, orientation }, view, 1000 / 60, 0.12);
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
	let view = chaseCamera(start, null, 0, 0.12);
	for (let i = 0; i < 60; i++) {
		pose = fly(pose, { pitch: 1, yaw: 0, roll: 1, boost: false, throttle: 0.5 }, 1000 / 60);
		view = chaseCamera(pose, view, 1000 / 60, 0.12);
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
	const view = chaseCamera(start, handoff, 1000 / 60, 0.12);
	expect(view.eye).toEqual(handoff.eye);
	expect(view.up).toEqual(handoff.up);
});

// The boom pulls in at walls (#864).
describe('clipBoom', () => {
	const from = { x: 0, y: 0, z: 0 };
	const seat: ChaseView = {
		eye: { x: 0, y: 0, z: -30 },
		target: from,
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
	};
	const open: BoomCast = () => null;
	// A wall across the boom line, its near face 12 m behind the craft.
	const wall = boxCaster([box({ x: 0, y: 0, z: -14 }, { x: 50, y: 50, z: 2 })]);

	it('leaves the seat alone in the open', () => {
		const clip = clipBoom(seat, from, open, null, 16);
		expect(clip.view).toBe(seat);
		expect(clip.reach).toBeCloseTo(30);
	});

	it('stops the eye in front of the first wall, the margin short of it', () => {
		const clip = clipBoom(seat, from, wall, null, 16);
		const wantZ = -(12 - BOOM_CLIP.margin);
		expect(clip.view.eye.z).toBeCloseTo(wantZ);
		expect(clip.view.eye.x).toBeCloseTo(0);
		// Target shifts by the same offset as eye (#4578) so the view direction stays unchanged.
		expect(clip.view.target.x).toBeCloseTo(seat.target.x);
		expect(clip.view.target.y).toBeCloseTo(seat.target.y);
		expect(clip.view.target.z).toBeCloseTo(seat.target.z + (wantZ - seat.eye.z));
		expect(clip.view.pivot).toEqual(from);
		expect(clip.reach).toBeCloseTo(12 - BOOM_CLIP.margin);
	});

	it('pulls in at once, never a frame inside the wall', () => {
		const clip = clipBoom(seat, from, wall, 30, 1);
		expect(clip.reach).toBeCloseTo(12 - BOOM_CLIP.margin);
	});

	it('eases back out once the space opens, and gets all the way', () => {
		let reach = 10;
		const seen: number[] = [];
		for (let i = 0; i < 300; i++) {
			reach = clipBoom(seat, from, open, reach, 16).reach;
			seen.push(reach);
		}
		expect(seen[0]).toBeGreaterThan(10);
		expect(seen[0]).toBeLessThan(15);
		for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]!);
		expect(seen.at(-1)).toBeCloseTo(30, 1);
	});

	it('never eases out past a wall that is still there', () => {
		const clip = clipBoom(seat, from, wall, 5, 1000);
		expect(clip.reach).toBeLessThanOrEqual(12 - BOOM_CLIP.margin + 1e-9);
	});

	it('holds still while paused', () => {
		expect(clipBoom(seat, from, open, 10, 0).reach).toBeCloseTo(10);
	});

	it('keeps the craft readable: no nearer than the floor', () => {
		const tight = boxCaster([box({ x: 0, y: 0, z: -3 }, { x: 50, y: 50, z: 1 })]);
		const clip = clipBoom(seat, from, tight, null, 16);
		expect(clip.reach).toBeCloseTo(BOOM_CLIP.nearest);
	});

	it('pulls in along the craft-to-eye line, raised seats too', () => {
		const raised = { ...seat, eye: { x: 0, y: 8, z: -30 } };
		const clip = clipBoom(raised, from, wall, null, 16);
		const { x, y, z } = clip.view.eye;
		expect(x).toBeCloseTo(0);
		expect(y / z).toBeCloseTo(8 / -30);
		expect(-z).toBeLessThan(12);
	});
});

describe('boxCaster', () => {
	it('finds what a raycast over every box finds', () => {
		let s = 7;
		const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
		const boxes = Array.from({ length: 300 }, () =>
			box(
				{ x: rnd() * 600, y: rnd() * 60, z: rnd() * 600 },
				{ x: 2 + Math.abs(rnd()) * 20, y: 2 + Math.abs(rnd()) * 20, z: 2 + Math.abs(rnd()) * 20 },
				{ x: 0, y: Math.sin(rnd()), z: 0, w: Math.cos(rnd()) }
			)
		);
		// The hold's slabs: huge, they span every cell.
		boxes.push(box({ x: 0, y: -50, z: 0 }, { x: 2000, y: 5, z: 2000 }));
		const cast = boxCaster(boxes);
		for (let i = 0; i < 400; i++) {
			const o = { x: rnd() * 600, y: rnd() * 60, z: rnd() * 600 };
			const d = { x: rnd(), y: rnd(), z: rnd() };
			const l = Math.hypot(d.x, d.y, d.z) || 1;
			const dir = { x: d.x / l, y: d.y / l, z: d.z / l };
			const want = raycast(boxes, o, dir, 40);
			const got = cast(o, dir, 40);
			if (want === null) expect(got).toBeNull();
			else expect(got).toBeCloseTo(want);
		}
	});
});

it('pickCamClip: on unless ?camclip=off', () => {
	expect(pickCamClip('')).toBe(true);
	expect(pickCamClip('?camclip=off')).toBe(false);
	expect(pickCamClip('?camclip=0')).toBe(false);
	expect(pickCamClip('?camclip=on')).toBe(true);
});

describe('Fighter camera distance zoom and first person (#3396)', () => {
	const pose = {
		position: { x: 10, y: 20, z: 30 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 120
	};

	it('scales third-person boom distance relative to default', () => {
		const def = chaseCamera(pose, null, 16, 0.25);
		const near = chaseCamera(pose, null, 16, 0.25, { scale: 0.5, firstPerson: false });
		const far = chaseCamera(pose, null, 16, 0.25, { scale: 1.5, firstPerson: false });
		const dist = (e: { x: number; y: number; z: number }) =>
			Math.hypot(e.x - pose.position.x, e.y - pose.position.y, e.z - pose.position.z);
		expect(dist(near.eye)).toBeCloseTo(dist(def.eye) * 0.5, 6);
		expect(dist(far.eye)).toBeCloseTo(dist(def.eye) * 1.5, 6);
	});

	it('places the eye in the cockpit looking down the nose in first person', () => {
		const fp = chaseCamera(pose, null, 16, 0.25, { scale: 0.5, firstPerson: true });
		expect(fp.eye.z).toBeGreaterThan(pose.position.z);
		expect(fp.eye.y).toBeGreaterThan(pose.position.y);
		expect(fp.target.z).toBeGreaterThan(fp.eye.z);
		expect(fp.target.y).toBeCloseTo(fp.eye.y, 6);
		expect(fp.pivot).toEqual(pose.position);
	});
});
