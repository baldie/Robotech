import { describe, expect, it } from 'vitest';
import { CHASE_BOOM, chaseCamera, clipBoom, type ChaseView } from './chase';
import {
	bunkerVolume,
	cityHold,
	cityVolume,
	floorVolume,
	HOLD_CLEARANCE,
	holdVolume,
	hullCast,
	keepInHull,
	lensClearance,
	nearestCast
} from './hull';
import { checkHullCases, hullCases, nearCorners, SHAPES } from './hull.checks';
import { CITY, WINDOW_DEPTH } from '../city/layout';
import { bunkerPlan, roomAir } from '../city/bunker';
import { cityLayout } from '../city/simCity';
import { spacyAir, type SpacyHangar } from '../city/spacyHangar';
import { CAMERA_FOV, CAMERA_NEAR } from '../sdf1';
import type { Vec3 } from '../math';

const view = (eye: Vec3, target: Vec3): ChaseView => ({
	eye,
	target,
	up: { x: 0, y: 1, z: 0 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
});

describe('the hold as a volume (#954)', () => {
	const hold = holdVolume(cityHold());

	it('is the hold the craft meets: its walls, the window sill, floor and girders', () => {
		expect(hold.depth({ x: 0, y: 100, z: 0 })).toBe(100);
		expect(hold.depth({ x: 0, y: 200, z: CITY.z1 })).toBeCloseTo(0);
		expect(hold.depth({ x: 0, y: 200, z: CITY.z0 })).toBeCloseTo(0);
		expect(hold.depth({ x: CITY.x0, y: 200, z: 0 })).toBeCloseTo(0);
		expect(hold.depth({ x: CITY.x1 - WINDOW_DEPTH, y: 200, z: 0 })).toBeCloseTo(0);
		expect(hold.depth({ x: 0, y: CITY.ceiling - CITY.girderDepth, z: 0 })).toBeCloseTo(0);
		expect(hold.depth({ x: 0, y: 50, z: CITY.z1 + 3 })).toBeLessThan(0);
	});

	it('rounds its corners on plan: a corner point is out, the arc is the face', () => {
		const round = holdVolume(cityHold(150));
		const corner = { x: CITY.x0, y: 100, z: CITY.z0 };
		expect(hold.depth(corner)).toBeCloseTo(0);
		expect(round.depth(corner)).toBeLessThan(-40);
		const c = { x: CITY.x0 + 150, z: CITY.z0 + 150 };
		const onArc = { x: c.x - 150 * Math.SQRT1_2, y: 100, z: c.z - 150 * Math.SQRT1_2 };
		expect(round.depth(onArc)).toBeCloseTo(0, 6);
	});

	it('keeps the near plane off a face: the clearance reaches the near plane corner', () => {
		const c = lensClearance(CAMERA_NEAR, CAMERA_FOV);
		const t = Math.tan(CAMERA_FOV / 2);
		const corner = CAMERA_NEAR * Math.hypot(1, t, t * 2.4);
		expect(c).toBeGreaterThan(corner);
		// The old 1.5 m margin was short of even the near plane itself (#954's cause).
		expect(CAMERA_NEAR).toBeGreaterThan(1.5);
		expect(HOLD_CLEARANCE.craft).toBeCloseTo(c);
		expect(HOLD_CLEARANCE.foot).toBeLessThan(1);
	});
});

describe('floorVolume (#4567)', () => {
	const ground = floorVolume();
	const c = HOLD_CLEARANCE.craft;

	it('measures height over the floor everywhere on plan with no walls or ceiling', () => {
		expect(ground.depth({ x: 0, y: 12, z: 0 })).toBe(12);
		expect(ground.depth({ x: 2500, y: 6, z: -2500 })).toBe(6);
		expect(ground.depth({ x: 1500, y: -3, z: 0 })).toBe(-3);
		expect(ground.depth({ x: 0, y: 750, z: 0 })).toBe(750);
		expect(floorVolume(2).depth({ x: 920, y: 5, z: 0 })).toBe(3);
	});

	it('clamps an eye below ground without pulling x or z back inside town bounds', () => {
		const target = { x: 1500, y: 6, z: 0 };
		const low = view({ x: 1500, y: -3.07, z: -23.7 }, target);
		const solved = keepInHull(low, ground, c);
		expect(solved.eye.y).toBeGreaterThanOrEqual(c - 1e-6);
		expect(solved.eye.x).toBeCloseTo(1500, 6);
		for (const corner of nearCorners(solved, CAMERA_NEAR)) expect(corner.y).toBeGreaterThan(0);

		const high = view({ x: 2500, y: 200, z: -1800 }, { x: 2500, y: 192, z: -1770 });
		expect(keepInHull(high, ground, c)).toBe(high);
	});

	it('clips a downward boom against the floor and leaves high or level booms open', () => {
		const cast = hullCast(ground, c);
		const hit = cast({ x: 920, y: 6, z: 0 }, { x: 0, y: -0.5, z: -Math.SQRT1_2 }, 32);
		expect(hit).not.toBeNull();
		expect(6 - 0.5 * hit!).toBeGreaterThanOrEqual(c - 1e-3);
		expect(cast({ x: 1500, y: 200, z: 0 }, { x: 0, y: 0.24, z: -0.97 }, 32)).toBeNull();
		expect(cast({ x: 1500, y: 2.55, z: 0 }, { x: 0, y: 0.243, z: -0.97 }, 32)).toBeNull();
	});
});

describe('keepInHull (#954)', () => {
	const hold = holdVolume(cityHold());
	const c = HOLD_CLEARANCE.craft;

	it('leaves a clear eye alone', () => {
		const v = view({ x: 0, y: 60, z: 30 }, { x: 0, y: 52, z: 0 });
		expect(keepInHull(v, hold, c)).toBe(v);
	});

	it("pulls David's shot in: a parked machine by the +z wall, the seat swung out past it", () => {
		const target = { x: 40, y: 8, z: CITY.z1 - 12 };
		const v = view({ x: 40 - 18, y: 14, z: CITY.z1 + 15 }, target);
		const solved = keepInHull(v, hold, c);
		expect(hold.depth(solved.eye)).toBeGreaterThanOrEqual(c - 1e-6);
		for (const p of nearCorners(solved, CAMERA_NEAR)) expect(hold.depth(p)).toBeGreaterThan(0);
		// In along the boom, not slid along the wall.
		const t = (solved.eye.x - target.x) / (v.eye.x - target.x);
		expect(t).toBeGreaterThan(0);
		expect(t).toBeLessThan(1);
		expect(solved.eye.z - target.z).toBeCloseTo((v.eye.z - target.z) * t, 6);
		expect(solved.target).toBe(target);
	});

	it('pushes the eye square off the wall when the target itself is nearer it than the clearance', () => {
		const target = { x: 0, y: 30, z: CITY.z1 - 1 };
		const solved = keepInHull(view({ x: 0, y: 36, z: CITY.z1 + 20 }, target), hold, c);
		expect(hold.depth(solved.eye)).toBeGreaterThanOrEqual(c - 1e-6);
		expect(solved.eye.x).toBeCloseTo(0, 6);
	});

	it('the boom clip over the hold cast keeps the clearance square to a wall at a grazing angle', () => {
		// The boom 5 degrees off the wall: the old 1.5 m along it was 0.13 m off the face.
		const target = { x: 0, y: 40, z: CITY.z1 - 6 };
		const a = (5 * Math.PI) / 180;
		const v = view({ x: -32 * Math.cos(a), y: 40, z: target.z + 32 * Math.sin(a) }, target);
		const cast = nearestCast(hullCast(hold, c));
		const clip = clipBoom(v, target, cast, null, 16);
		expect(hold.depth(clip.view.eye)).toBeGreaterThanOrEqual(c - 1e-6);
	});

	it('settles smoothly: as the seat swings toward the wall the eye never jumps', () => {
		const target = { x: 0, y: 20, z: CITY.z1 - 15 };
		const cast = hullCast(hold, c);
		let reach: number | null = null;
		let last: Vec3 | null = null;
		// From along the wall to square at it, a tenth of a degree a frame: the boom comes in as it swings.
		for (let i = 0; i <= 900; i++) {
			const a = (i / 1800) * Math.PI;
			const eye = { x: target.x - 32 * Math.cos(a), y: 28, z: target.z + 32 * Math.sin(a) };
			const clip = clipBoom(view(eye, target), target, cast, reach, 16);
			reach = clip.reach;
			const solved = keepInHull(clip.view, hold, c);
			if (last) {
				const step = Math.hypot(
					solved.eye.x - last.x,
					solved.eye.y - last.y,
					solved.eye.z - last.z
				);
				// A tenth of a degree moves the full boom's eye 0.06 m; at a grazing angle the
				// pull-in slides it faster along the wall, but nothing pops.
				expect(step).toBeLessThan(0.3);
			}
			last = solved.eye;
		}
	});

	it('comes in from the pivot, not the target, when the view names one (#1152)', () => {
		// A pit under the street, as a bunker's room: the eye just under its ceiling,
		// the aim point through its wall and over the street, in the hold.
		const pit = bunkerVolume(hold, [bunkerPlan({ x0: 0, x1: 30, z0: 0, z1: 30 }, 'z0', 0, 1)]);
		const room = roomAir(bunkerPlan({ x0: 0, x1: 30, z0: 0, z1: 30 }, 'z0', 0, 1));
		const mx = (room.x0 + room.x1) / 2;
		const pivot = { x: mx, y: -2.4, z: room.z1 - 1.5 };
		const target = { x: mx, y: 6, z: room.z1 + 8 };
		const eye = { x: mx, y: -0.3, z: room.z1 - 4.5 };
		const f = HOLD_CLEARANCE.foot;
		// Without the pivot the march from the target leaves the eye over the street.
		expect(keepInHull(view(eye, target), pit, f).eye.y).toBeGreaterThan(0);
		const solved = keepInHull({ ...view(eye, target), pivot }, pit, f);
		expect(solved.eye.y).toBeLessThan(0);
		expect(pit.depth(solved.eye)).toBeGreaterThanOrEqual(f - 1e-6);
		expect(solved.target).toBe(target);
	});

	it('a straight chase seat by the wall comes in too', () => {
		const half = Math.SQRT1_2;
		const pose = {
			// Nose down +x along the +z wall, banked so the boom's lift swings the eye out.
			position: { x: 0, y: 60, z: CITY.z1 - 4 },
			orientation: { x: half * Math.sin(0.6), y: half, z: 0, w: half },
			speed: 0
		};
		const chase = chaseCamera(pose, null, 16, 0.2);
		const solved = keepInHull(chase, hold, c);
		expect(hold.depth(solved.eye)).toBeGreaterThanOrEqual(c - 1e-6);
	});
});

describe('the camera inside the hold, a sample of every wall and corner (#954)', () => {
	for (const { name, shape } of SHAPES)
		it(name, () => {
			const cases = hullCases(shape, 3, [6, 200], [0.5, 6, 30], 8, [-0.4, 0, 0.5], [22, 32]);
			checkHullCases(shape, cases, HOLD_CLEARANCE.craft, CAMERA_NEAR);
		});

	it('on foot, with its own near plane', () => {
		const shape = SHAPES[2]!.shape;
		const cases = hullCases(shape, 3, [1.7], [0.2, 2], 8, [-0.2, 0.2], [3.5]);
		checkHullCases(shape, cases, HOLD_CLEARANCE.foot, 0.1);
	});
});

describe('the camera in the U.N. Spacy hangar (#1478)', () => {
	// David, 2026-12-14: at the bottom of the lift "no bunker room [...] just the space
	// background"; then "the camera was sitting outside of the wall of the bunker".
	const c = HOLD_CLEARANCE.craft;
	const hangars = [1, 2, 3, 7].map((seed) => {
		const layout = cityLayout('?unhangar=on', seed);
		return { seed, h: layout.spacyHangars![0]!, volume: cityVolume(layout) };
	});
	/** In the hall's air or the shaft's, with the lens's clearance to spare inside the volume. */
	const inHangar = (h: SpacyHangar, p: Vec3) =>
		spacyAir(h).some(
			(a) =>
				p.x > a.min.x &&
				p.x < a.max.x &&
				p.y > a.min.y &&
				p.y < a.max.y &&
				p.z > a.min.z &&
				p.z < a.max.z
		);
	/** The chase seat: CHASE_BOOM behind a machine facing `ahead` (unit, on plan), its pivot `at`. */
	const seat = (at: Vec3, ahead: readonly [number, number]): ChaseView => ({
		...view(
			{
				x: at.x - ahead[0] * CHASE_BOOM.back,
				y: at.y + CHASE_BOOM.up,
				z: at.z - ahead[1] * CHASE_BOOM.back
			},
			at
		),
		pivot: at
	});

	it('has a hangar in every sampled city', () => {
		for (const { seed, h } of hangars) expect(h, `seed ${seed}`).toBeTruthy();
	});

	it("keeps the eye in the hall with the machine at the lift's foot, the seat behind it past the hall's front wall", () => {
		for (const { seed, h, volume } of hangars) {
			// Driven on from the street, facing into the depot: the seat is toward the street, out past the front wall.
			const at = { x: (h.pad.x0 + h.pad.x1) / 2, y: h.floor + 2, z: (h.pad.z0 + h.pad.z1) / 2 };
			const v = seat(at, [-h.out[0], -h.out[1]]);
			expect(inHangar(h, v.eye), `seed ${seed}: the seat starts outside`).toBe(false);
			const eye = keepInHull(v, volume, c).eye;
			expect(inHangar(h, eye), `seed ${seed}: eye ${JSON.stringify(eye)}`).toBe(true);
			expect(volume.depth(eye)).toBeGreaterThanOrEqual(c - 1e-3);
		}
	});

	it('keeps the eye in the hall with the machine by a side wall, the seat swung out through it', () => {
		for (const { seed, h, volume } of hangars) {
			const r = h.hall;
			const midX = (r.x0 + r.x1) / 2,
				midZ = (r.z0 + r.z1) / 2;
			// Each wall in turn: 3 m off it, on the floor, facing away from it.
			const cases: [Vec3, [number, number]][] = [
				[{ x: r.x0 + 3, y: h.floor + 2, z: midZ }, [1, 0]],
				[{ x: r.x1 - 3, y: h.floor + 2, z: midZ }, [-1, 0]],
				[{ x: midX, y: h.floor + 2, z: r.z0 + 3 }, [0, 1]],
				[{ x: midX, y: h.floor + 2, z: r.z1 - 3 }, [0, -1]]
			];
			for (const [at, ahead] of cases) {
				const eye = keepInHull(seat(at, ahead), volume, c).eye;
				expect(
					inHangar(h, eye),
					`seed ${seed} at ${JSON.stringify(at)}: eye ${JSON.stringify(eye)}`
				).toBe(true);
				expect(volume.depth(eye)).toBeGreaterThanOrEqual(c - 1e-3);
			}
		}
	});

	it('keeps the eye in the shaft or the hall all the way down the ride', () => {
		for (const { seed, h, volume } of hangars) {
			for (let i = 0; i <= 20; i++) {
				const deck = h.ground + ((h.floor - h.ground) * i) / 20;
				// Under the street: once the machine's pivot is below it, the eye must be too.
				const at = { x: (h.pad.x0 + h.pad.x1) / 2, y: deck + 2, z: (h.pad.z0 + h.pad.z1) / 2 };
				if (at.y > h.ceiling) continue;
				const eye = keepInHull(seat(at, [-h.out[0], -h.out[1]]), volume, c).eye;
				expect(
					inHangar(h, eye),
					`seed ${seed} deck ${deck.toFixed(1)}: eye ${JSON.stringify(eye)}`
				).toBe(true);
			}
		}
	});
});
