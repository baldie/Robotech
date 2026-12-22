import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import type { FlightState } from '../flight/model';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { footCamera } from '../onfoot/camera';
import { createPilot, heightAt, lookFrom, PILOT } from '../onfoot/pilot';
import { CAMERA_FOV, CAMERA_NEAR } from '../sdf1';
import {
	BODY_FADE,
	bodyFade,
	boxGap,
	cylinderGap,
	easeFade,
	pilotBounds,
	type BodyFadeTuning
} from './bodyFade';
import { CHASE_BOOM, chaseCamera, clipBoom, type ChaseView } from './chase';
import { FOOT_NEAR, LENS_ASPECT } from './hull';

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const unit = (v: Vec3): Vec3 => {
	const l = Math.hypot(v.x, v.y, v.z);
	return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const cross = (a: Vec3, b: Vec3): Vec3 => ({
	x: a.y * b.z - a.z * b.y,
	y: a.z * b.x - a.x * b.z,
	z: a.x * b.y - a.y * b.x
});

/**
 * Points over the near plane's rectangle for `view`, at the widest screen
 * either way up (`fov` the narrower side's): what the near plane can touch.
 */
function nearPlane(view: ChaseView, near: number, fov: number): Vec3[] {
	const f = unit(sub(view.target, view.eye));
	const r = unit(cross(f, view.up));
	const u = cross(r, f);
	const t = Math.tan(fov / 2) * near;
	const out: Vec3[] = [];
	for (const [w, h] of [
		[t * LENS_ASPECT, t],
		[t, t * LENS_ASPECT]
	] as const)
		for (let i = -4; i <= 4; i++)
			for (let k = -4; k <= 4; k++) {
				const a = (i / 4) * w;
				const b = (k / 4) * h;
				out.push({
					x: view.eye.x + f.x * near + r.x * a + u.x * b,
					y: view.eye.y + f.y * near + r.y * a + u.y * b,
					z: view.eye.z + f.z * near + r.z * a + u.z * b
				});
			}
	return out;
}

interface Body {
	readonly name: string;
	readonly tuning: BodyFadeTuning;
	readonly near: number;
	/** The eye at each pull-in, from the seat (first) in to the body. */
	readonly views: readonly ChaseView[];
	readonly gap: (p: Vec3) => number;
}

/** The fades down the pull-in, and the near plane's touch at each. */
function sweep(b: Body) {
	return b.views.map((view) => ({
		view,
		fade: bodyFade(b.gap(view.eye), b.near, CAMERA_FOV, b.tuning),
		touches: nearPlane(view, b.near, CAMERA_FOV).some((p) => b.gap(p) <= 0)
	}));
}

const along = (view: ChaseView, from: Vec3, s: number): ChaseView => ({
	...view,
	eye: {
		x: from.x + (view.eye.x - from.x) * s,
		y: from.y + (view.eye.y - from.y) * s,
		z: from.z + (view.eye.z - from.z) * s
	}
});
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => 1 - i / n);

/** The pilot facing +z, a wall coming in behind them from 4 m to touching. */
function pilotBody(): Body {
	const pilot = { ...createPilot({ x: 0, y: 0, z: 0 }, 0), pitch: -0.12 };
	const bounds = pilotBounds(pilot.position, heightAt(0, PILOT));
	const views: ChaseView[] = [footCamera(pilot, null, STEP_MS, PILOT, [])];
	// The wall's face from 4 m behind the pilot's middle to against their back.
	for (let d = 4; d >= PILOT.radius - 1e-9; d -= 0.025) {
		const wall = box({ x: 0, y: 2, z: -d - 0.1 }, { x: 5, y: 3, z: 0.1 });
		views.push(footCamera(pilot, null, STEP_MS, PILOT, [wall]));
	}
	// And on in to the head, whatever else might pull it.
	const head = lookFrom(pilot, PILOT).head;
	const last = views.at(-1)!;
	for (const s of steps(10)) views.push(along(last, head, s));
	return {
		name: 'pilot on foot',
		tuning: BODY_FADE.pilot,
		near: FOOT_NEAR,
		views,
		gap: (p) => cylinderGap(p, bounds)
	};
}

/** A craft at `pose` in bounds about its pivot, the chase seat pulled in along its boom to the pivot. */
function craftBody(
	name: string,
	min: Vec3,
	max: Vec3,
	seat: (pose: FlightState) => ChaseView
): Body {
	const pose: FlightState = {
		position: { x: 10, y: 20, z: 30 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 0
	};
	const view = seat(pose);
	const p = pose.position;
	const bounds = {
		min: { x: p.x + min.x, y: p.y + min.y, z: p.z + min.z },
		max: { x: p.x + max.x, y: p.y + max.y, z: p.z + max.z }
	};
	return {
		name,
		tuning: BODY_FADE.craft,
		near: CAMERA_NEAR,
		views: steps(200).map((s) => along(view, p, s)),
		gap: (q) => boxGap(q, bounds)
	};
}

const BODIES: readonly Body[] = [
	pilotBody(),
	// The VF-1 Fighter: 14.2 m long, 14.8 m across the wings spread.
	craftBody('Fighter', { x: -7.4, y: -2, z: -7.5 }, { x: 7.4, y: 2.5, z: 7.5 }, (pose) =>
		chaseCamera(pose, null, STEP_MS, 0.2)
	),
	// Battloid standing: its pivot 11.4 m up (core/guardian/view), the eye over its shoulder.
	craftBody('Battloid', { x: -4.5, y: -11.6, z: -3.5 }, { x: 4.5, y: 2.5, z: 4 }, (pose) => ({
		eye: { x: pose.position.x - 5.5, y: pose.position.y + 3, z: pose.position.z - 19 },
		target: { x: pose.position.x, y: pose.position.y + 1, z: pose.position.z + 30 },
		up: { x: 0, y: 1, z: 0 },
		boomOrientation: pose.orientation
	}))
];

describe('the followed body at the camera pulled in (#1090)', () => {
	for (const body of BODIES) {
		describe(body.name, () => {
			const rows = sweep(body);
			it('is whole at its seat', () => {
				expect(rows[0]!.fade).toBe(1);
				expect(rows[0]!.touches).toBe(false);
			});
			it('fades through a band, never coming back on the way in', () => {
				for (let i = 1; i < rows.length; i++)
					expect(rows[i]!.fade).toBeLessThanOrEqual(rows[i - 1]!.fade + 1e-12);
				expect(rows.some((r) => r.fade > 0.05 && r.fade < 0.95)).toBe(true);
			});
			it('is hidden whenever the near plane would touch its bounds', () => {
				const touching = rows.filter((r) => r.touches);
				expect(touching.length).toBeGreaterThan(0);
				for (const r of touching) expect(r.fade).toBe(0);
			});
			it('is hidden with the eye in it', () => {
				expect(rows.at(-1)!.fade).toBe(0);
			});
		});
	}

	it('on the real boom clip, the Fighter is gone at its nearest reach', () => {
		const pose: FlightState = {
			position: { x: 0, y: 0, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 0
		};
		const seat = chaseCamera(pose, null, STEP_MS, 0.2);
		const bounds = { min: { x: -7.4, y: -2, z: -7.5 }, max: { x: 7.4, y: 2.5, z: 7.5 } };
		const fadeAt = (wall: number | null) => {
			const clip = clipBoom(seat, pose.position, () => wall, null, STEP_MS);
			return bodyFade(boxGap(clip.view.eye, bounds), CAMERA_NEAR, CAMERA_FOV, BODY_FADE.craft);
		};
		expect(fadeAt(null)).toBe(1);
		expect(fadeAt(Math.hypot(CHASE_BOOM.back, CHASE_BOOM.up) - 1)).toBe(1);
		expect(fadeAt(2)).toBe(0);
	});
});

describe('easeFade', () => {
	const t = BODY_FADE.pilot;
	it('goes down at once and comes back quickly', () => {
		expect(easeFade(1, 0, STEP_MS, t)).toBe(0);
		const back = easeFade(0, 1, STEP_MS, t);
		expect(back).toBeGreaterThan(0);
		expect(back).toBeLessThan(1);
		let k = 0;
		for (let i = 0; i < 30; i++) k = easeFade(k, 1, STEP_MS, t);
		expect(k).toBe(1);
	});
	it('takes the wanted fade after a cut', () => {
		expect(easeFade(null, 0.4, STEP_MS, t)).toBe(0.4);
	});
});
