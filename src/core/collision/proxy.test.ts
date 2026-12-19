import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { rotateVector } from '../math';
import { bounds, box, clearOf, pushOut, rayBoxExit, raycast, sweep, type Box } from './proxy';

const cube = box({ x: 0, y: 0, z: 0 }, { x: 10, y: 10, z: 10 });
const RADIUS = 2;

function length(v: { x: number; y: number; z: number }) {
	return Math.hypot(v.x, v.y, v.z);
}

describe('pushing a sphere out of a box', () => {
	it('leaves a clear sphere alone', () => {
		expect(pushOut([cube], { x: 0, y: 0, z: 13 }, RADIUS)).toBeNull();
		expect(pushOut([cube], { x: 0, y: 0, z: 12 }, RADIUS)).toBeNull();
	});

	it('treats a sphere a rounding error inside the surface as clear (#57 review)', () => {
		// One ulp of overlap used to report a contact whose normal was pure noise:
		// a full-strength shake and a nose kick from resting on the hull.
		expect(pushOut([cube], { x: 0, y: 0, z: 12 - 1e-12 }, RADIUS)).toBeNull();
		const corner = 10 + (RADIUS - 1e-12) / Math.sqrt(3);
		expect(pushOut([cube], { x: corner, y: corner, z: corner }, RADIUS)).toBeNull();
	});

	it('pushes a sphere touching a face back to the surface along the face normal', () => {
		const hit = pushOut([cube], { x: 3, y: -4, z: 11 }, RADIUS)!;
		expect(hit.position).toEqual({ x: 3, y: -4, z: 12 });
		expect(hit.normal).toEqual({ x: 0, y: 0, z: 1 });
		expect(hit.depth).toBeCloseTo(1);
	});

	it('pushes a sphere whose centre is inside out through the nearest face', () => {
		const hit = pushOut([cube], { x: 9, y: 2, z: -1 }, RADIUS)!;
		expect(hit.normal).toEqual({ x: 1, y: 0, z: 0 });
		expect(hit.position.x).toBeCloseTo(12);
		expect(hit.position.y).toBe(2);
	});

	it('pushes off an edge and a corner along the diagonal', () => {
		const edge = pushOut([cube], { x: 11, y: 11, z: 0 }, RADIUS)!;
		expect(edge.normal.x).toBeCloseTo(Math.SQRT1_2);
		expect(edge.normal.y).toBeCloseTo(Math.SQRT1_2);
		expect(edge.normal.z).toBeCloseTo(0);
		expect(length({ x: edge.position.x - 10, y: edge.position.y - 10, z: 0 })).toBeCloseTo(RADIUS);

		const corner = pushOut([cube], { x: 11, y: 11, z: 11 }, RADIUS)!;
		for (const axis of ['x', 'y', 'z'] as const) {
			expect(corner.normal[axis]).toBeCloseTo(1 / Math.sqrt(3));
		}
		const offset = {
			x: corner.position.x - 10,
			y: corner.position.y - 10,
			z: corner.position.z - 10
		};
		expect(length(offset)).toBeCloseTo(RADIUS);
	});

	it('respects a box rotated in world space', () => {
		// 45 degrees about Y: the box's local +X face now looks along (1, 0, -1).
		const s = Math.sin(Math.PI / 8);
		const turned = box(
			{ x: 100, y: 0, z: 0 },
			{ x: 10, y: 10, z: 10 },
			{ x: 0, y: s, z: 0, w: Math.cos(Math.PI / 8) }
		);
		const direction = { x: Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 };
		const probe = { x: 100 + direction.x * 11, y: 0, z: direction.z * 11 };
		const hit = pushOut([turned], probe, RADIUS)!;
		expect(hit.normal.x).toBeCloseTo(direction.x);
		expect(hit.normal.z).toBeCloseTo(direction.z);
		expect(hit.position.x).toBeCloseTo(100 + direction.x * 12);
		// Along the box's local Z the same distance is far outside it.
		expect(pushOut([turned], { x: 100 + 11, y: 0, z: 0 }, RADIUS)).not.toBeNull();
		expect(pushOut([turned], { x: 100 + 17, y: 0, z: 0 }, RADIUS)).toBeNull();
	});

	it('settles a sphere wedged between two boxes outside both', () => {
		const left = box({ x: -6, y: 0, z: 0 }, { x: 5, y: 10, z: 10 });
		const right = box({ x: 6.5, y: 0, z: 0 }, { x: 5, y: 10, z: 10 });
		const hit = pushOut([left, right], { x: 0, y: 0, z: 11 }, RADIUS)!;
		expect(pushOut([left, right], hit.position, RADIUS - 1e-6)).toBeNull();
		expect(hit.normal.z).toBeGreaterThan(0.5);
	});
});

describe('sweeping a sphere along a step', () => {
	const slab: Box = box({ x: 0, y: 0, z: 0 }, { x: 50, y: 50, z: 0.5 });

	it('cannot tunnel through a 1 m slab at 320 m/s', () => {
		const step = (320 * STEP_MS) / 1000;
		// Start just clear of the slab, heading straight through it.
		let position = { x: 0, y: 0, z: -(RADIUS + 0.5 + 0.01) };
		for (let i = 0; i < 30; i++) {
			const next = { x: position.x, y: position.y, z: position.z + step };
			position = sweep([slab], position, next, RADIUS).position;
			expect(position.z).toBeLessThanOrEqual(-(RADIUS + 0.5) + 1e-9);
		}
	});

	it('cannot tunnel even when one step is longer than the slab and sphere together', () => {
		const result = sweep([slab], { x: 0, y: 0, z: -10 }, { x: 0, y: 0, z: 10 }, RADIUS);
		expect(result.position.z).toBeCloseTo(-(RADIUS + 0.5));
		expect(result.normal).toEqual({ x: 0, y: 0, z: -1 });
	});

	it('slides along a surface it meets at an angle, keeping the tangential motion', () => {
		const result = sweep([cube], { x: 0, y: 0, z: 12.5 }, { x: 8, y: 0, z: 11.5 }, RADIUS);
		expect(result.position.z).toBeCloseTo(12);
		expect(result.position.x).toBeCloseTo(8);
		expect(result.normal).toEqual({ x: 0, y: 0, z: 1 });
	});

	it('reports nothing for a step that stays clear', () => {
		const result = sweep([cube], { x: 0, y: 0, z: 20 }, { x: 5, y: 0, z: 20 }, RADIUS);
		expect(result.normal).toBeNull();
		expect(result.position).toEqual({ x: 5, y: 0, z: 20 });
	});
});

describe('the union bounds early-out', () => {
	const tilted = box(
		{ x: 40, y: -10, z: 5 },
		{ x: 6, y: 2, z: 9 },
		{ x: 0.2, y: 0.4, z: -0.1, w: Math.sqrt(1 - 0.04 - 0.16 - 0.01) }
	);
	const boxes = [cube, tilted];

	it('holds every corner of every box', () => {
		const b = bounds(boxes);
		for (const p of boxes) {
			for (const sx of [-1, 1])
				for (const sy of [-1, 1])
					for (const sz of [-1, 1]) {
						const c = rotateVector(p.orientation, {
							x: sx * p.half.x,
							y: sy * p.half.y,
							z: sz * p.half.z
						});
						for (const a of ['x', 'y', 'z'] as const) {
							expect(p.center[a] + c[a]).toBeGreaterThanOrEqual(b.min[a] - 1e-9);
							expect(p.center[a] + c[a]).toBeLessThanOrEqual(b.max[a] + 1e-9);
						}
					}
		}
	});

	it('only skips steps that the full sweep finds clear', () => {
		const b = bounds(boxes);
		let seed = 7;
		const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
		let skipped = 0;
		for (let i = 0; i < 4000; i++) {
			const from = { x: 30 + random() * 40, y: random() * 40, z: random() * 40 };
			const to = {
				x: from.x + random() * 10,
				y: from.y + random() * 10,
				z: from.z + random() * 10
			};
			if (!clearOf(b, from, to, RADIUS)) continue;
			skipped++;
			const result = sweep(boxes, from, to, RADIUS);
			expect(result.normal).toBeNull();
			expect(result.position).toBe(to);
		}
		// The sample must exercise both sides of the test.
		expect(skipped).toBeGreaterThan(200);
		expect(skipped).toBeLessThan(3800);
	});

	it('does not skip a step that grazes a box', () => {
		expect(clearOf(bounds([cube]), { x: 0, y: 0, z: 12.5 }, { x: 8, y: 0, z: 11.5 }, RADIUS)).toBe(
			false
		);
		expect(clearOf(bounds([cube]), { x: 0, y: 0, z: 40 }, { x: 0, y: 0, z: 30 }, RADIUS)).toBe(
			true
		);
	});
});

describe('a ray against the boxes (#220, the gun)', () => {
	const wall = box({ x: 0, y: 0, z: 50 }, { x: 10, y: 10, z: 1 });
	const near = box({ x: 0, y: 0, z: 20 }, { x: 1, y: 1, z: 1 });
	const forward = { x: 0, y: 0, z: 1 };

	it('meets the near face of a box straight ahead', () => {
		expect(raycast([wall], { x: 0, y: 0, z: 0 }, forward, 100)).toBeCloseTo(49);
	});

	it('takes the nearest of several, in any order', () => {
		expect(raycast([wall, near], { x: 0, y: 0, z: 0 }, forward, 100)).toBeCloseTo(19);
		expect(raycast([near, wall], { x: 0, y: 0, z: 0 }, forward, 100)).toBeCloseTo(19);
	});

	it('misses past its reach, beside a box, and behind the origin', () => {
		expect(raycast([wall], { x: 0, y: 0, z: 0 }, forward, 40)).toBeNull();
		expect(raycast([near], { x: 5, y: 0, z: 0 }, forward, 100)).toBeNull();
		expect(raycast([wall], { x: 0, y: 0, z: 60 }, forward, 100)).toBeNull();
	});

	it('meets a turned box on its turned face', () => {
		// A 45-degree turn about y: the corner points at the origin, sqrt(2) nearer.
		const s = Math.SQRT1_2;
		const turned = box(
			{ x: 0, y: 0, z: 30 },
			{ x: 1, y: 1, z: 1 },
			{ x: 0, y: Math.sin(Math.PI / 8), z: 0, w: Math.cos(Math.PI / 8) }
		);
		expect(raycast([turned], { x: 0, y: 0, z: 0 }, forward, 100)).toBeCloseTo(30 - Math.SQRT2, 5);
		expect(rotateVector(turned.orientation, { x: 1, y: 0, z: 0 }).x).toBeCloseTo(s);
	});

	it('starts at 0 inside a box', () => {
		expect(raycast([wall], { x: 0, y: 0, z: 50 }, forward, 100)).toBe(0);
	});
});

describe('rayBoxExit', () => {
	const block = box({ x: 55, y: 12, z: 65 }, { x: 15, y: 12, z: 15 });

	it('finds the far face distance and outward normal from an entry face', () => {
		const out = rayBoxExit(block, { x: 42, y: 10, z: 50 }, { x: 0, y: 0, z: 1 });
		expect(out).not.toBeNull();
		expect(out!.distance).toBeCloseTo(30, 5);
		expect(out!.normal).toEqual({ x: 0, y: 0, z: 1 });
	});

	it('finds the roof exit and upward normal when angled up', () => {
		const inv = 1 / Math.SQRT2;
		const out = rayBoxExit(block, { x: 55, y: 20, z: 50 }, { x: 0, y: inv, z: inv });
		expect(out).not.toBeNull();
		expect(out!.distance).toBeCloseTo(4 * Math.SQRT2, 5);
		expect(out!.normal).toEqual({ x: 0, y: 1, z: 0 });
	});

	it('finds the sloped roof exit on a wedge box', () => {
		const wedge: Box = {
			...block,
			slope: { axis: 'z', sign: 1, drop: 12 }
		};
		// Enters z = 50 at y = 20 moving +z: roof drops linearly from y = 24 at z = 50 to y = 12 at z = 80,
		// so it meets the slope at z = 60 (distance 10).
		const out = rayBoxExit(wedge, { x: 55, y: 20, z: 50 }, { x: 0, y: 0, z: 1 });
		expect(out).not.toBeNull();
		expect(out!.distance).toBeCloseTo(10, 5);
		expect(out!.normal.y).toBeGreaterThan(0.5);
		expect(out!.normal.z).toBeGreaterThan(0.1);
	});

	it('returns null when the ray misses the box', () => {
		expect(rayBoxExit(block, { x: 0, y: 10, z: 50 }, { x: 0, y: 0, z: 1 })).toBeNull();
	});
});
