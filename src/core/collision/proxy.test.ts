import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { box, pushOut, sweep, type Box } from './proxy';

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
