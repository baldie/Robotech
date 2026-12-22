/**
 * A fighter landed on its gear keeps its chase seat (#1841). David: landed and
 * stopped in the city, the camera "somehow locks" low inside the craft. The
 * pivot rides 2.55 m over the street (spare/takeoff TAKEOFF.rideHeight), nearer
 * the hold's floor than the lens's clearance, and the hold's cast read 0 from
 * any origin there, so the boom sat at its nearest reach and the body fade hid
 * the craft. The seat is solved the way main.ts solves it: the chase boom,
 * clipped over the city's boxes and the hold's cast, then held in the hold.
 */
import { describe, expect, it } from 'vitest';
import { boxCaster, CHASE_BOOM, chaseCamera, clipBoom, type ChaseView } from './chase';
import {
	cityVolume,
	HOLD_CLEARANCE,
	hullCast,
	keepInHull,
	nearestCast,
	type HullVolume
} from './hull';
import { cityLayout } from '../city/simCity';
import { levelAt, TAKEOFF } from '../spare/takeoff';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';

const c = HOLD_CLEARANCE.craft;
const FULL = Math.hypot(CHASE_BOOM.back, CHASE_BOOM.up);
/** The Veritech fighter's half length, about (m): an eye nearer than this is on it. */
const HALF_LENGTH = 8;

/** The seat main.ts draws for a craft landed at `at`, heading `yaw` (radians, 0 is +z). */
function landedSeat(volume: HullVolume, boxes: readonly Box[], at: Vec3, yaw: number): ChaseView {
	const pose = { position: at, orientation: levelAt(yaw), speed: 0 };
	const seat = chaseCamera(pose, null, 16, 0.2);
	const cast = nearestCast(boxCaster(boxes), hullCast(volume, c));
	let reach: number | null = null;
	let view = seat;
	// A second still: the craft sits, the boom has time to come back out if it can.
	for (let i = 0; i < 60; i++) {
		const clip = clipBoom(seat, at, cast, reach, 16);
		reach = clip.reach;
		view = keepInHull(clip.view, volume, c);
	}
	return view;
}

const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('the chase seat of a fighter landed on its gear (#1841)', () => {
	const volume = cityVolume(cityLayout('', 5));

	it('on the open street the eye is the full chase seat, behind and above', () => {
		// David's spot (the landing shot's street, city 5), and a few headings.
		for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7]) {
			const at = { x: -682.25, y: TAKEOFF.rideHeight, z: -41.72 };
			const view = landedSeat(volume, [], at, yaw);
			expect(gap(view.eye, at)).toBeCloseTo(FULL, 3);
			expect(view.eye.y).toBeGreaterThan(at.y + CHASE_BOOM.up - 1e-6);
			// Behind it: the eye is on the far side of the pivot from the nose.
			const ahead = { x: Math.sin(yaw), z: Math.cos(yaw) };
			expect((view.eye.x - at.x) * ahead.x + (view.eye.z - at.z) * ahead.z).toBeLessThan(
				-CHASE_BOOM.back + 1e-3
			);
		}
	});

	it('beside a building the eye stays off the craft, never on its pivot', () => {
		const at = { x: -682.25, y: TAKEOFF.rideHeight, z: -41.72 };
		// A wall 6 m off the left wing, running along the craft's heading (+x).
		const wall: Box = {
			center: { x: at.x, y: 20, z: at.z + 6 + 5 },
			half: { x: 60, y: 20, z: 5 },
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const view = landedSeat(volume, [wall], at, Math.PI / 2);
		expect(gap(view.eye, at)).toBeGreaterThan(HALF_LENGTH * 2);
		expect(view.eye.x).toBeLessThan(at.x - HALF_LENGTH);
	});

	it('the hold cast from an origin inside the floor clearance reads the ray, not 0', () => {
		const at = { x: -682.25, y: TAKEOFF.rideHeight, z: -41.72 };
		const up = { x: -0.97, y: 0.243, z: 0 };
		const len = Math.hypot(up.x, up.y);
		const dir = { x: up.x / len, y: up.y / len, z: 0 };
		expect(hullCast(volume, c)(at, dir, FULL)).toBeNull();
		// Into the floor it still stops at once.
		expect(hullCast(volume, c)(at, { x: 0, y: -1, z: 0 }, FULL)).toBeLessThan(0.01);
	});
});
