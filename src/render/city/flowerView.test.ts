import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { PATCH, type Patch } from '../../core/earth/flowers';
import { auditShadows } from '../shadowPolicy';
import { bloomShape, patchShape } from './flowerShape';
import { createFlowerView, patchLook } from './flowerView';
import { CITY_LOOK } from './looks';

/** Two patches, five stalks each in a ring. */
const PATCHES: Patch[] = [0.2, 0.7].map((seed, k) => ({
	kind: 'yard',
	x: 40 * k,
	z: 10,
	seed,
	stalks: [0, 1, 2, 3, 4].map((i) => {
		const a = (i / 5) * 2 * Math.PI;
		return { x: 0.7 * Math.sin(a), z: 0.7 * Math.cos(a), tall: 2.2 + 0.15 * i };
	})
}));
const EYE = { x: 0, y: 2, z: -6 };

describe('how a Flower of Life looks (#3227)', () => {
	const TORN = 5000;
	const after = (ms: number) => patchLook({ torn: [TORN] }, 0, TORN + ms, 0);
	const ripe = patchLook({ torn: [null] }, 0, 0, 0);

	it('ripe, open round a lit pod; pulled at, its vines drawn back and its light up', () => {
		expect(ripe).toMatchObject({ open: 1, dull: 0, flare: 0, pod: 1, spread: 0 });
		expect(ripe.light[0]).toBeGreaterThan(0);
		const nearly = patchLook({ torn: [null] }, 0, 0, 0.9);
		expect(nearly.spread).toBeGreaterThan(0.8);
		expect(nearly.light[0]).toBeGreaterThan(ripe.light[0]);
	});

	it('torn, flares with no pod for as long as the Invid feel it, then is shut, dull and dark', () => {
		expect(after(1000)).toMatchObject({ flare: 1, pod: 0 });
		expect(after(1000).light[0]).toBeGreaterThan(2 * ripe.light[0]);
		expect(after(10_000)).toMatchObject({ open: 0, dull: 1, flare: 0, pod: 0, light: [0, 0] });
	});

	it('opens slowly as it grows back, unlit until it is ready, and never pops', () => {
		const late = after(210_000);
		expect(late.open).toBeGreaterThan(0.2);
		expect(late.open).toBeLessThan(0.6);
		expect([late.light, late.pod > 0]).toEqual([[0, 0], true]);
		expect(after(300_000)).toEqual(ripe);
		for (let ms = 10_000; ms < 300_000; ms += 100)
			expect(Math.abs(after(ms + 100).open - after(ms).open)).toBeLessThan(0.03);
	});
});

describe('the Flowers of Life, drawn (#3227)', () => {
	it('are vines and flowers inside the patch’s own reach, few enough for a phone', () => {
		for (const p of PATCHES)
			for (const low of [false, true]) {
				const { vines, blooms } = patchShape(p, low);
				const open = bloomShape(blooms, { open: 1, dull: 0, flare: 0 });
				const shut = bloomShape(blooms, { open: 0, dull: 1, flare: 0 });
				expect(blooms.length).toBeGreaterThan(20);
				// Written over in place, so never a different size.
				expect(shut.positions).toHaveLength(open.positions.length);
				const all = [...vines.positions, ...open.positions];
				expect(all.every(Number.isFinite)).toBe(true);
				expect(all.length / 9).toBeLessThan(low ? 3000 : 6000);
				const over = (from: number) => all.filter((_, i) => i % 3 === from);
				const [xs, ys, zs] = [over(0), over(1), over(2)];
				const far = Math.max(...xs.map((x, i) => Math.hypot(x, zs[i]!)));
				expect(far).toBeLessThan(PATCH.spread + 0.4);
				const top = Math.max(...ys);
				expect(top).toBeGreaterThan(2.4);
				expect(top).toBeLessThan(3.5);
			}
	});

	it('cast shadows, answer a pull, and light only while ripe or torn', () => {
		const scene = new Scene(new NullEngine());
		const view = createFlowerView(scene, PATCHES, CITY_LOOK, false);
		expect(view).not.toBeNull();
		const part = (k: number, what: string) =>
			view!.meshes.find((m) => m.name === `Flower of Life ${k}: ${what}`)!;
		const ripe = { torn: [null, null] };
		view!.frame(ripe, undefined, 0, EYE);
		expect(auditShadows(scene)).toEqual([]);
		const lit = part(0, 'light').scaling.x;
		view!.frame(ripe, { patch: 0, heldMs: 1800 }, 16, EYE);
		expect(part(0, 'light').scaling.x).toBeGreaterThan(lit);
		expect(part(0, 'vines').scaling.x).toBeGreaterThan(1.1);
		expect(part(1, 'vines').scaling.x).toBe(1);
		// Let go, it is as it was.
		view!.frame(ripe, undefined, 2000, EYE);
		expect(part(0, 'vines').scaling.x).toBe(1);
		expect(part(0, 'light').scaling.x).toBeCloseTo(lit);
		// The first torn and long quiet: no pod, no light. The other as before.
		view!.frame({ torn: [2000, null] }, undefined, 13_000, EYE);
		const on = (k: number) => ['pod', 'light'].map((w) => part(k, w).isEnabled(false));
		expect([on(0), on(1)]).toEqual([
			[false, false],
			[true, true]
		]);
		view!.dispose();
		expect(createFlowerView(scene, [], CITY_LOOK, false)).toBeNull();
	});
});
