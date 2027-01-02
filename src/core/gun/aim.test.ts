import { describe, expect, it } from 'vitest';
import type { FlightState } from '../flight/model';
import { defaultBattloidTuning, defaultGuardianTuning } from '../guardian/mode';
import { gunner } from '../guardian/view';
import {
	AIM_ARC,
	AIM_CONE,
	AIM_CONE_OLD,
	aimLimits,
	arcAim,
	aimRay,
	aimToScreen,
	bodyYawToward,
	clampAim,
	edgeTurn,
	reachable,
	pickAimArc,
	pickMouseAim,
	pickMouseFire,
	pickMouseTurn,
	rayAim,
	screenToAim,
	type Lens
} from './aim';

const deg = (r: number) => (r * 180) / Math.PI;
// A 16:9 landscape screen at the game's fov (render/scene FOV, vertical on landscape).
const wide: Lens = { fov: 0.83, aspect: 16 / 9, vertical: true };
const eye = { x: 0, y: 10, z: 0 };
// Looking straight down +z, level.
const ahead = { x: 0, y: 10, z: 50 };

describe('the screen point and the aim (#397)', () => {
	it('the middle of the screen is the view centre', () => {
		const a = screenToAim({ x: 0, y: 0 }, wide);
		expect(a.x).toBeCloseTo(0, 12);
		expect(a.y).toBeCloseTo(0, 12);
	});

	it('the top edge is half the vertical fov up, the right edge the wider half', () => {
		const top = screenToAim({ x: 0, y: -1 }, wide);
		expect(deg(Math.atan(top.y))).toBeCloseTo(deg(0.83 / 2), 6);
		const right = screenToAim({ x: 1, y: 0 }, wide);
		expect(right.x).toBeCloseTo(Math.tan(0.83 / 2) * (16 / 9), 6);
	});

	it('maps back to the same screen point', () => {
		const p = { x: 0.3, y: -0.7 };
		const back = aimToScreen(screenToAim(p, wide), wide);
		expect(back.x).toBeCloseTo(p.x, 9);
		expect(back.y).toBeCloseTo(p.y, 9);
	});

	it('a portrait screen fixes the horizontal fov instead', () => {
		const tall: Lens = { fov: 0.83, aspect: 9 / 16, vertical: false };
		expect(screenToAim({ x: 1, y: 0 }, tall).x).toBeCloseTo(Math.tan(0.83 / 2), 9);
	});
});

describe('the aim cone (#397)', () => {
	it('clamps to the cone where the screen reaches past it', () => {
		const limits = aimLimits(wide);
		// 16:9 reaches about 38 degrees each side: the cone's 35 bites.
		expect(deg(Math.atan(limits.x))).toBeCloseTo(AIM_CONE.yawDeg, 6);
		// The top of a landscape screen is about 24 degrees up: inside the cone.
		expect(deg(Math.atan(limits.y))).toBeCloseTo(deg(0.83 / 2), 6);
		const far = clampAim({ x: 5, y: -5 }, limits);
		expect(far).toEqual({ x: limits.x, y: -limits.y });
		const near = { x: 0.1, y: 0.2 };
		expect(clampAim(near, limits)).toEqual(near);
	});

	it('a tall screen is clamped vertically at the cone', () => {
		const tall: Lens = { fov: 0.83, aspect: 9 / 16, vertical: false };
		expect(deg(Math.atan(aimLimits(tall).y))).toBeCloseTo(AIM_CONE.pitchDeg, 6);
	});
});

describe('aimRay (#397)', () => {
	it('from the eye, through the screen centre, is the view line', () => {
		const ray = aimRay(eye, ahead, { x: 0, y: 0 });
		expect(ray.origin).toEqual(eye);
		expect(ray.direction.x).toBeCloseTo(0, 9);
		expect(ray.direction.y).toBeCloseTo(0, 9);
		expect(ray.direction.z).toBeCloseTo(1, 9);
	});

	it('through a point up and right, goes up and right by those angles', () => {
		const a = { x: Math.tan(0.3), y: Math.tan(0.2) };
		const { direction: d } = aimRay(eye, ahead, a);
		expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 9);
		expect(Math.atan2(d.x, d.z)).toBeCloseTo(0.3, 9);
		expect(d.y / d.z).toBeCloseTo(Math.tan(0.2), 9);
	});

	it('follows a camera that looks down a little', () => {
		const down = { x: 0, y: 5, z: 50 };
		const { direction: d } = aimRay(eye, down, { x: 0, y: 0 });
		expect(d.y).toBeLessThan(0);
		// Aimed up by the camera's own tilt, it is level again.
		const tilt = Math.atan2(5, 50);
		const level = aimRay(eye, down, { x: 0, y: Math.tan(tilt) }).direction;
		expect(level.y).toBeCloseTo(0, 9);
	});
});

describe('rayAim (#4580)', () => {
	it('is the inverse of aimRay on level, tilted and turned cameras', () => {
		const cameras = [
			{ eye, target: ahead },
			{ eye, target: { x: 0, y: 5, z: 50 } },
			{ eye, target: { x: 30, y: 24, z: 40 } },
			{ eye: { x: -12, y: 8, z: 15 }, target: { x: 20, y: 2, z: -18 } }
		];
		const points = [
			{ x: 0, y: 0 },
			{ x: 0, y: 0.12 },
			{ x: -0.25, y: 0.31 },
			{ x: 0.4, y: -0.18 }
		];
		for (const cam of cameras)
			for (const p of points) {
				const { direction } = aimRay(cam.eye, cam.target, p);
				const back = rayAim(cam.eye, cam.target, direction);
				expect(back).not.toBeNull();
				expect(back!.x).toBeCloseTo(p.x, 9);
				expect(back!.y).toBeCloseTo(p.y, 9);
			}
	});

	it('returns null for rays behind or perpendicular to the camera', () => {
		expect(rayAim(eye, ahead, { x: 0, y: 0, z: -1 })).toBeNull();
		expect(rayAim(eye, ahead, { x: 1, y: 0, z: 0 })).toBeNull();
	});
});

describe('the body turns after the aim (#397)', () => {
	const limits = aimLimits(wide);
	it('is still in the middle third of the cone', () => {
		expect(edgeTurn({ x: 0, y: 0 }, limits)).toBe(0);
		const half = Math.tan(Math.atan(limits.x) * 0.35);
		expect(edgeTurn({ x: half * 0.99, y: 0 }, limits)).toBe(0);
		expect(edgeTurn({ x: -half * 0.99, y: 0.3 }, limits)).toBe(0);
	});

	it('grows toward the side edge, each way', () => {
		const at = (share: number) => Math.tan(Math.atan(limits.x) * share);
		const a = edgeTurn({ x: at(0.6), y: 0 }, limits);
		const b = edgeTurn({ x: at(0.8), y: 0 }, limits);
		const c = edgeTurn({ x: limits.x, y: 0 }, limits);
		expect(a).toBeGreaterThan(0);
		expect(b).toBeGreaterThan(a);
		expect(c).toBeGreaterThan(b);
		expect(c).toBeCloseTo(AIM_CONE.edgeTurn, 9);
		expect(edgeTurn({ x: -limits.x, y: 0 }, limits)).toBeCloseTo(-AIM_CONE.edgeTurn, 9);
	});

	it('turns at the full rate at the edge, and starts at 0.35 of the way (#768)', () => {
		expect(AIM_CONE.edgeTurn).toBe(1);
		expect(AIM_CONE.edgeStart).toBe(0.35);
		const at = (share: number) => Math.tan(Math.atan(limits.x) * share);
		expect(edgeTurn({ x: limits.x, y: 0 }, limits)).toBeCloseTo(1, 9);
		expect(edgeTurn({ x: -limits.x, y: 0 }, limits)).toBeCloseTo(-1, 9);
		expect(edgeTurn({ x: at(0.34), y: 0 }, limits)).toBe(0);
		expect(edgeTurn({ x: at(0.4), y: 0 }, limits)).toBeGreaterThan(0);
		// The old zone (0.5) was still at rest here.
		expect(edgeTurn({ x: at(0.4), y: 0 }, limits, AIM_CONE_OLD)).toBe(0);
	});

	it('?mouseturn=old brings back the 0.4 cap and the zone from 0.5 (#768)', () => {
		expect(pickMouseTurn('')).toBe(AIM_CONE);
		expect(pickMouseTurn('?mouseturn=old')).toBe(AIM_CONE_OLD);
		expect(AIM_CONE_OLD.edgeTurn).toBe(0.4);
		expect(AIM_CONE_OLD.edgeStart).toBe(0.5);
		expect(edgeTurn({ x: limits.x, y: 0 }, limits, pickMouseTurn('?mouseturn=old'))).toBeCloseTo(
			0.4,
			9
		);
	});

	it('turns the model toward the aim, smoothed and limited', () => {
		const far = { x: limits.x, y: 0 };
		const once = bodyYawToward(0, far, 16);
		expect(once).toBeGreaterThan(0);
		let yaw = 0;
		for (let i = 0; i < 300; i++) yaw = bodyYawToward(yaw, far, 16);
		expect(deg(yaw)).toBeCloseTo(AIM_CONE.bodyYawDeg, 3);
		// No aim, it comes back square.
		for (let i = 0; i < 300; i++) yaw = bodyYawToward(yaw, null, 16);
		expect(Math.abs(yaw)).toBeLessThan(1e-3);
	});
});

describe('?mouseaim=off (#397)', () => {
	it('is on unless switched off', () => {
		expect(pickMouseAim('')).toBe(true);
		expect(pickMouseAim('?mouseaim=on')).toBe(true);
		expect(pickMouseAim('?mouseaim=off')).toBe(false);
	});
});

describe('?mousefire=off (#855)', () => {
	it('is on unless switched off', () => {
		expect(pickMouseFire('')).toBe(true);
		expect(pickMouseFire('?mousefire=on')).toBe(true);
		expect(pickMouseFire('?mousefire=off')).toBe(false);
	});
});

describe("the gun's arc (#929)", () => {
	// Guardian on the street at the origin facing +z, its soles on y = 0.
	const G = defaultGuardianTuning.footHeight;
	const B = defaultBattloidTuning.footHeight;
	const pose = (y: number): FlightState => ({
		position: { x: 0, y, z: 0 },
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		speed: 0
	});
	const guardianSeat = (tilt = 0) => gunner(pose(G), 0, tilt, G);
	const battloidSeat = (tilt = 0) => gunner(pose(B), 1, tilt, B);
	// A tall screen opens the cone's full 30 degrees down (on 16:9, looking down #546 does as much).
	const limits = aimLimits({ fov: 0.83, aspect: 9 / 16, vertical: false });
	const lands = (g: ReturnType<typeof gunner>, a: { x: number; y: number }) => {
		const { direction: d } = aimRay(g.eye, g.target, a);
		const t = (g.eye.y - g.ground) / -d.y;
		return { x: g.eye.x + d.x * t, z: g.eye.z + d.z * t, down: d.y < 0 };
	};

	it("the high chase camera's cone reaches the street behind the machine (the bug)", () => {
		const g = guardianSeat();
		// On 16:9 too, looking down (#546): the bottom of the screen lands behind.
		const tilted = guardianSeat((-25 * Math.PI) / 180);
		const bottom16 = aimLimits(wide).y;
		expect(lands(tilted, { x: 0, y: -bottom16 }).z).toBeLessThan(0);
		const held16 = arcAim({ x: 0, y: -bottom16 }, aimLimits(wide), tilted);
		expect(lands(tilted, held16).z).toBeGreaterThan(0);
		// The eye sits above and behind; the bottom of the cone lands short of the machine.
		expect(g.eye.z).toBeLessThan(0);
		expect(g.eye.y).toBeGreaterThan(g.mount.y);
		const bottom = lands(g, { x: 0, y: -limits.y });
		expect(bottom.down).toBe(true);
		expect(bottom.z).toBeLessThan(0);
		expect(reachable(aimRay(g.eye, g.target, { x: 0, y: -limits.y }).direction, g)).toBe(false);
	});

	it('holds the reticle where it lands ahead of the gun, in Guardian and Battloid', () => {
		for (const g of [guardianSeat(), battloidSeat()]) {
			for (const x of [-limits.x, -limits.x / 2, 0, limits.x / 2, limits.x]) {
				const held = arcAim({ x, y: -limits.y }, limits, g);
				// It stopped on the edge: higher up the screen, same column.
				expect(held.y).toBeGreaterThan(-limits.y);
				expect(held.x).toBeCloseTo(x, 9);
				const at = lands(g, held);
				if (!at.down) continue;
				const ahead = at.z - g.mount.z;
				expect(ahead).toBeGreaterThan(0);
				// No steeper than the depression limit from the mount.
				const flat = Math.hypot(at.x - g.mount.x, ahead);
				const below = Math.atan2(g.mount.y - g.ground, flat);
				expect(deg(below)).toBeLessThanOrEqual(AIM_ARC.depressionDeg + 1e-3);
				// ...and on the edge, not short of it: a touch lower is out of reach.
				const lower = aimRay(g.eye, g.target, { x: held.x, y: held.y - 1e-3 }).direction;
				expect(reachable(lower, g)).toBe(false);
			}
		}
	});

	it('leaves an aim the gun can reach alone', () => {
		const g = guardianSeat();
		for (const a of [
			{ x: 0, y: 0 },
			{ x: 0.3, y: 0.2 },
			{ x: -limits.x, y: limits.y }
		])
			expect(arcAim(a, limits, g)).toEqual(a);
	});

	it('looking down (#546) brings the edge up the screen, never behind', () => {
		const level = arcAim({ x: 0, y: -limits.y }, limits, guardianSeat());
		const g = guardianSeat((-25 * Math.PI) / 180);
		const down = arcAim({ x: 0, y: -limits.y }, limits, g);
		expect(down.y).toBeGreaterThan(level.y);
		expect(lands(g, down).z).toBeGreaterThan(0);
	});

	it('never reaches behind the mount, nor wider than the arc either side', () => {
		const g = guardianSeat();
		expect(reachable({ x: 0, y: 0, z: -1 }, g)).toBe(false);
		expect(reachable({ x: 0, y: 0.2, z: -1 }, g)).toBe(false);
		const wide = (deg: number) => {
			const r = (deg * Math.PI) / 180;
			return { x: Math.sin(r), y: 0, z: Math.cos(r) };
		};
		expect(reachable(wide(AIM_ARC.yawDeg - 1), g)).toBe(true);
		expect(reachable(wide(AIM_ARC.yawDeg + 1), g)).toBe(false);
		expect(reachable({ x: 0, y: 1, z: 0 }, g)).toBe(true);
	});

	it('?aimarc=off is the kill switch', () => {
		expect(pickAimArc('')).toBe(true);
		expect(pickAimArc('?aimarc=on')).toBe(true);
		expect(pickAimArc('?aimarc=off')).toBe(false);
	});
});
