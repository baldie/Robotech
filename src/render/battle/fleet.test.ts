import { describe, expect, it } from 'vitest';
import { STAR_RADIUS } from '../sky';
import {
	attitudeOf,
	depthSlices,
	depthStep,
	DEPTH_GAP,
	HERO_ATTITUDE,
	HULLS,
	pickHulls,
	POSE_RADIUS,
	radialRange,
	remapRadius,
	shipPose
} from './fleet';
import { FIRE_RADIUS, HULL_FAR, HULL_NEAR, STAR_MARGIN } from './index';
import { generateBattle, LOOKS } from './plan';
import type { Vec3 } from '../vec3';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3) => Math.hypot(...a);
/** The flagship's half-extents along bow, crown and side (tools/flagship). */
const HALF: Vec3 = [2012, 315, 291];

describe('pickHulls', () => {
	it('reads ?hulls=, defaulting to the downloaded model for the heroes in its own paint (#212)', () => {
		expect(pickHulls('').id).toBe('n');
		expect(pickHulls('?hulls=flat').model).toBe(false);
		expect(pickHulls('?hulls=B').id).toBe('b');
		expect(pickHulls('?hulls=nonsense').id).toBe('n');
		expect(HULLS.a.model && HULLS.b.model).toBe(true);
	});

	it('keeps today’s look behind ?hulls=gen, and a, b and flat as they were (#212)', () => {
		for (const id of ['gen', 'a', 'b', 'flat'] as const) expect(HULLS[id].heroes).toBe('generated');
		expect({ ...HULLS.gen, id: 'a', name: '' }).toEqual({ ...HULLS.a, name: '' });
	});

	it('draws the heroes from the downloaded model, authored or in the grey-green of #163', () => {
		expect(HULLS.n.heroes).toBe('nupetiet');
		expect(HULLS.n.heroPaint).toBeNull();
		expect(HULLS.ng.heroes).toBe('nupetiet');
		const paint = HULLS.ng.heroPaint!;
		// Greener than it is red or blue, and as bright as the map it recolours.
		expect(paint[1]).toBeGreaterThan(paint[0]);
		expect(paint[1]).toBeGreaterThan(paint[2]);
		expect(0.2126 * paint[0] + 0.7152 * paint[1] + 0.0722 * paint[2]).toBeCloseTo(1, 2);
		// The smaller ships keep the generated hull in #163's verdict, grey-green.
		expect(HULLS.n.tint).toEqual(HULLS.a.tint);
		expect(HULLS.ng.tint).toEqual(HULLS.a.tint);
	});
});

describe('shipPose', () => {
	it('gives every planned ship an orthonormal, right-handed frame at the pose radius', () => {
		for (const look of [LOOKS.a, LOOKS.c, LOOKS.d]) {
			for (const ship of generateBattle(look).ships) {
				const pose = shipPose(ship, ship.hero ? HERO_ATTITUDE : attitudeOf(ship.seed), 4024);
				for (const axis of [pose.bow, pose.crown, pose.side]) expect(len(axis)).toBeCloseTo(1, 6);
				expect(dot(pose.bow, pose.crown)).toBeCloseTo(0, 6);
				expect(dot(pose.bow, pose.side)).toBeCloseTo(0, 6);
				expect(len(pose.position)).toBeCloseTo(POSE_RADIUS, 3);
				// The crown never turns away from the viewer by much: no belly-up hulls.
				expect(dot(pose.crown, ship.direction)).toBeLessThan(0.2);
			}
		}
	});

	it('keeps the silhouette’s angular length across the view, however the hull is yawed', () => {
		const ship = generateBattle(LOOKS.c).ships.find((s) => s.hero)!;
		const pose = shipPose(ship, HERO_ATTITUDE, 4024);
		// Bow and stern, projected onto the view plane at the pose radius.
		const end = (k: number): Vec3 =>
			pose.position.map((p, i) => p + pose.bow[i]! * k * 2012 * pose.scale) as unknown as Vec3;
		const angle = (a: Vec3, b: Vec3) => Math.acos(dot(a, b) / (len(a) * len(b)));
		const seen = (angle(end(1), end(-1)) * 180) / Math.PI;
		// The plan's length is R tan(size) at the shell; its angle is about size.
		expect(seen).toBeGreaterThan(ship.size * 0.85);
		expect(seen).toBeLessThan(ship.size * 1.1);
	});

	it('gives ordinary ships a seeded attitude in a sane range', () => {
		for (let seed = 0; seed < 200; seed++) {
			const a = attitudeOf(seed * 7919);
			expect(Math.abs(a.yaw)).toBeLessThanOrEqual(28);
			expect(a.pitch).toBeGreaterThanOrEqual(4);
			expect(a.pitch).toBeLessThanOrEqual(22);
		}
	});
});

describe('depth slices', () => {
	it('stack the ships behind the gunfire and in front of the stars, hero nearest', () => {
		expect(HULL_NEAR).toBeGreaterThan(FIRE_RADIUS);
		expect(HULL_FAR).toBeLessThanOrEqual(STAR_RADIUS - STAR_MARGIN);
		for (const look of Object.values(LOOKS)) {
			const ships = generateBattle(look).ships;
			const slices = depthSlices(ships, HULL_NEAR, HULL_FAR);
			expect(slices).toHaveLength(ships.length);
			for (let i = 0; i < slices.length; i++) {
				const [near, far] = slices[i]!;
				expect(near).toBeGreaterThanOrEqual(HULL_NEAR - 1e-6);
				expect(far).toBeLessThanOrEqual(HULL_FAR + 1e-6);
				expect(far).toBeGreaterThan(near);
			}
			// Back to front across every front (#155 review): a hazier ship lies
			// wholly behind a clearer one, and every hero in front of every other ship.
			const nearer = (a: (typeof ships)[number], b: (typeof ships)[number]) =>
				a.hero === b.hero ? a.haze < b.haze : !!a.hero;
			for (const [i, a] of ships.entries()) {
				for (const [j, b] of ships.entries()) {
					if (nearer(a, b))
						expect(slices[i]![1], `${look.id} ${i} over ${j}`).toBeLessThan(slices[j]![0]);
				}
			}
			// Gaps a 24-bit depth buffer can tell apart at this range with margin (~0.5 m a step).
			const sorted = [...slices].sort((p, q) => p[0] - q[0]);
			for (let i = 1; i < sorted.length; i++) {
				expect(sorted[i]![0] - sorted[i - 1]![1]).toBeGreaterThanOrEqual(DEPTH_GAP - 1e-6);
			}
			expect(DEPTH_GAP).toBeGreaterThanOrEqual(10 * depthStep(HULL_FAR));
			// The hero has the deepest slice of its front, for the most depth precision.
			for (const [i, ship] of ships.entries()) {
				if (!ship.hero) continue;
				const width = slices[i]![1] - slices[i]![0];
				for (const [j, other] of ships.entries()) {
					if (!other.hero) expect(width).toBeGreaterThan(slices[j]![1] - slices[j]![0]);
				}
			}
		}
	});

	it('squeezes a ship monotonically into its slice', () => {
		const from: [number, number] = [4300, 5100],
			to: [number, number] = [4600, 4700];
		let last = -Infinity;
		for (let r = 4200; r <= 5200; r += 25) {
			const m = remapRadius(r, from, to);
			expect(m).toBeGreaterThanOrEqual(to[0]);
			expect(m).toBeLessThanOrEqual(to[1]);
			expect(m).toBeGreaterThanOrEqual(last);
			last = m;
		}
		expect(remapRadius(4300, from, to)).toBe(4600);
		expect(remapRadius(5100, from, to)).toBe(4700);
	});

	it('bounds a posed hull from the inside of a face as well as its corners', () => {
		// Broadside, the nearest point is mid-hull, nearer than any corner.
		const pose = {
			position: [0, 0, POSE_RADIUS] as Vec3,
			bow: [1, 0, 0] as Vec3,
			crown: [0, 1, 0] as Vec3,
			side: [0, 0, 1] as Vec3,
			scale: 1
		};
		const [near, far] = radialRange(pose, HALF);
		expect(near).toBeCloseTo(POSE_RADIUS - HALF[2], 6);
		expect(far).toBeCloseTo(Math.hypot(HALF[0], HALF[1], POSE_RADIUS + HALF[2]), 6);
	});
});
