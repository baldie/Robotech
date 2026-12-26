import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import type { Patch } from '../../core/earth/flowers';
import { auditShadows } from '../shadowPolicy';
import { LEAN, leant, leanTo, UPRIGHT } from './flowerLean';
import { bloomShape, patchShape } from './flowerShape';
import { createFlowerView } from './flowerView';
import { CITY_LOOK } from './looks';

const PATCH: Patch = {
	kind: 'yard',
	x: 30,
	z: 10,
	seed: 0.4,
	stalks: [0, 1, 2, 3, 4].map((i) => {
		const a = (i / 5) * 2 * Math.PI;
		return { x: 0.7 * Math.sin(a), z: 0.7 * Math.cos(a), tall: 2.2 + 0.15 * i };
	})
};
const OPEN = { open: 1, dull: 0, flare: 0 };
const EYE = { x: 30, y: 2, z: 0 };
const near = (dx: number, dz: number) => ({ x: PATCH.x + dx, y: 0, z: PATCH.z + dz });

describe('which way the flowers lean (#3228)', () => {
	it('is toward a body within about five metres, and no way for one further off', () => {
		expect(leanTo(PATCH, [near(3, 0)]).x).toBeCloseTo(1);
		expect(leanTo(PATCH, [near(0, -3)]).z).toBeCloseTo(-1);
		expect(leanTo(PATCH, [near(LEAN.reach + 1, 0)])).toEqual(UPRIGHT);
		expect(leanTo(PATCH, [])).toEqual(UPRIGHT);
	});

	it('is toward the nearer of two', () => {
		const [me, invid] = [near(3, 0), near(-2.4, 0)];
		expect(leanTo(PATCH, [me, invid]).x).toBeCloseTo(-1);
		expect(leanTo(PATCH, [me, near(-4, 0)]).x).toBeCloseTo(1);
	});

	it('comes on slowly, gets there, and settles when it is gone, at any frame rate', () => {
		const to = leanTo(PATCH, [near(3, 0)]);
		const after = (ms: number, frame: number, from = UPRIGHT, at = to) => {
			let l = from;
			for (let t = 0; t < ms; t += frame) l = leant(l, at, frame);
			return l;
		};
		expect(after(200, 20).x).toBeGreaterThan(0.02);
		expect(after(200, 20).x).toBeLessThan(0.4);
		expect(after(6000, 20).x).toBeGreaterThan(0.98);
		expect(after(1000, 10).x).toBeCloseTo(after(1000, 50).x, 3);
		expect(after(12_000, 20, to, UPRIGHT)).toEqual(UPRIGHT);
	});
});

describe('the flowers, leant (#3228)', () => {
	const { blooms } = patchShape(PATCH, false);
	/** The middle of each face of `g`, and its flowers' share facing +x. */
	const middle = (g: { positions: readonly number[] }, axis: 0 | 2) =>
		g.positions.filter((_, i) => i % 3 === axis).reduce((a, b) => a + b, 0) /
		(g.positions.length / 3);

	it('turn their faces to it, all of them, and are the same flowers', () => {
		const still = bloomShape(blooms, OPEN);
		expect(bloomShape(blooms, OPEN, UPRIGHT).positions).toEqual(still.positions);
		const east = bloomShape(blooms, OPEN, { x: 1, z: 0 });
		const west = bloomShape(blooms, OPEN, { x: -1, z: 0 });
		expect(east.positions).toHaveLength(still.positions.length);
		expect(east.positions.every(Number.isFinite)).toBe(true);
		expect(middle(east, 0)).toBeGreaterThan(middle(still, 0) + 0.05);
		expect(middle(west, 0)).toBeLessThan(middle(still, 0) - 0.05);
		expect(Math.abs(middle(east, 2) - middle(still, 2))).toBeLessThan(0.05);
	});

	it('never jump as they turn', () => {
		let was = bloomShape(blooms, OPEN, UPRIGHT).positions;
		for (let k = 1; k <= 50; k++) {
			const a = (k / 50) * 2 * Math.PI;
			const l = Math.min(1, k / 10);
			const now = bloomShape(blooms, OPEN, { x: Math.sin(a) * l, z: Math.cos(a) * l }).positions;
			const most = Math.max(...now.map((v, i) => Math.abs(v - was[i]!)));
			expect(most).toBeGreaterThan(0);
			expect(most, `step ${k}`).toBeLessThan(0.3);
			was = now;
		}
	});

	it('are drawn so: toward whoever is there, turning only for a while, and back', () => {
		const scene = new Scene(new NullEngine());
		const view = createFlowerView(scene, [PATCH], CITY_LOOK, false)!;
		const part = (what: string) => view.meshes.find((m) => m.name === `Flower of Life 0: ${what}`)!;
		const xs = () => middle({ positions: [...part('flowers').getVerticesData('position')!] }, 0);
		let clock = 0;
		const run = (ms: number, warm: readonly { x: number; y: number; z: number }[]) => {
			for (const end = clock + ms; clock < end; clock += 50)
				view.frame({ torn: [null] }, undefined, clock, EYE, warm);
		};
		run(100, []);
		const still = xs();
		expect(view.turning()).toBeNull();
		run(400, [near(3, 0)]);
		expect(view.turning()?.share ?? 0).toBeGreaterThan(0.1);
		expect(view.turning()?.at).toMatchObject({ x: PATCH.x, z: PATCH.z });
		run(8000, [near(3, 0)]);
		expect(view.turning()).toBeNull();
		expect(xs()).toBeGreaterThan(still + 0.05);
		run(8000, [near(3, 0), near(-2, 0)]);
		expect(xs()).toBeLessThan(still - 0.05);
		run(14_000, []);
		expect(xs()).toBeCloseTo(still, 5);
		expect(auditShadows(scene)).toEqual([]);
		view.dispose();
	});

	it('have a little golden dust over them while they are ripe, seen from near by', () => {
		const scene = new Scene(new NullEngine());
		const view = createFlowerView(scene, [PATCH], CITY_LOOK, false)!;
		const dust = () =>
			view.meshes.find((m) => m.name === 'Flower of Life 0: dust')?.isEnabled(false);
		view.frame({ torn: [null] }, undefined, 1000, EYE, []);
		expect(dust()).toBe(true);
		view.frame({ torn: [null] }, undefined, 1016, { x: 300, y: 2, z: 0 }, []);
		expect(dust()).toBe(false);
		view.frame({ torn: [900] }, undefined, 60_000, EYE, []);
		expect(dust()).toBe(false);
		view.dispose();
	});
});
