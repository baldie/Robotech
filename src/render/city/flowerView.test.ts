import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { FLOWERS, PATCH, type Patch } from '../../core/earth/flowers';
import { HOLDS } from '../../core/hold/hold';
import { auditShadows } from '../shadowPolicy';
import { bloomShape, patchShape } from './flowerShape';
import { createFlowerView, patchLook } from './flowerView';
import { CITY_LOOK } from './looks';

const AT: Patch[] = [0, 1].map((k) => ({
	kind: 'yard',
	x: 40 * k,
	z: 10,
	seed: 0.2 + 0.5 * k,
	stalks: [0, 1, 2, 3, 4].map((i) => ({
		x: 0.7 * Math.sin(i * 1.2566),
		z: 0.7 * Math.cos(i * 1.2566),
		tall: 2.2 + 0.15 * i
	}))
}));
const EYE = { x: 0, y: 2, z: -6 };

describe('the Flowers of Life, drawn (#3227)', () => {
	it('look ripe, torn, bare, growing and ripe again, each unlike the last', () => {
		const torn = 5000;
		const look = (ms: number) => patchLook({ torn: [torn] }, 0, torn + ms, 0);
		const ripe = patchLook({ torn: [null] }, 0, 0, 0);
		expect(ripe).toMatchObject({ open: 1, dull: 0, flare: 0, pod: 1 });
		expect(ripe.light[0]).toBeGreaterThan(0);
		// It flares for as long as the Invid feel it, and no longer.
		expect(look(1000)).toMatchObject({ open: 1, flare: 1, pod: 0 });
		expect(look(1000).light[0]).toBeGreaterThan(2 * ripe.light[0]);
		expect(look(FLOWERS.callMs)).toMatchObject({ open: 0, dull: 1, flare: 0, light: [0, 0] });
		const half = look(FLOWERS.growMs * 0.7);
		expect(half.open).toBeGreaterThan(0.2);
		expect(half.open).toBeLessThan(0.6);
		expect(half.light).toEqual([0, 0]);
		expect(look(FLOWERS.growMs)).toEqual(ripe);
		// Never a jump on the way: a flower opens, it does not pop.
		for (let ms = FLOWERS.callMs; ms < FLOWERS.growMs; ms += 100)
			expect(Math.abs(look(ms + 100).open - look(ms).open)).toBeLessThan(0.03);
	});

	it('stands on its own stalks, inside its vines’ reach, light enough for a phone', () => {
		for (const low of [false, true])
			for (const p of AT) {
				const { vines, blooms } = patchShape(p, low);
				const open = bloomShape(blooms, { open: 1, dull: 0, flare: 0 });
				const shut = bloomShape(blooms, { open: 0, dull: 1, flare: 0 });
				expect(shut.positions).toHaveLength(open.positions.length);
				const all = [...vines.positions, ...open.positions];
				expect(all.every(Number.isFinite)).toBe(true);
				const tris = all.length / 9;
				expect(tris).toBeLessThan(low ? 3000 : 6000);
				for (let i = 0; i < all.length; i += 3) {
					expect(Math.hypot(all[i]!, all[i + 2]!)).toBeLessThan(PATCH.spread + 0.4);
					expect(all[i + 1]!).toBeLessThan(PATCH.tall[1] + 0.6);
				}
			}
	});

	it('casts, spreads as it is pulled, and lights only while it is ripe or torn', () => {
		const scene = new Scene(new NullEngine());
		const view = createFlowerView(scene, AT, CITY_LOOK, false)!;
		const named = (name: string) => view.meshes.find((m) => m.name === name)!;
		const ripe = { torn: [null, null] };
		view.frame(ripe, undefined, 0, EYE);
		expect(auditShadows(scene)).toEqual([]);
		const light = named('Flower of Life 0: light');
		const still = light.scaling.x;
		view.frame(ripe, { patch: 0, heldMs: HOLDS.pull * 0.9 }, 16, EYE);
		expect(light.scaling.x).toBeGreaterThan(still);
		expect(named('Flower of Life 0: vines').scaling.x).toBeGreaterThan(1.1);
		expect(named('Flower of Life 1: vines').scaling.x).toBe(1);
		// Let go, it comes back as it was.
		view.frame(ripe, undefined, 2000, EYE);
		expect(named('Flower of Life 0: vines').scaling.x).toBe(1);
		expect(light.scaling.x).toBeCloseTo(still);
		view.frame({ torn: [2000, null] }, undefined, 2000 + FLOWERS.callMs + 50, EYE);
		expect([light.isEnabled(false), named('Flower of Life 0: pod').isEnabled(false)]).toEqual([
			false,
			false
		]);
		expect(named('Flower of Life 1: light').isEnabled(false)).toBe(true);
		view.dispose();
		expect(createFlowerView(scene, [], CITY_LOOK, false)).toBeNull();
	});
});
