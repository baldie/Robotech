import { afterEach, describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Pickup } from '../../core/city/protoculture';
import { CITY_LOOK } from './looks';
import { loadKit, proceduralSource, type KitItems } from './kitView';
import { createPickupView, PICKUP_LOOK } from './pickupView';

vi.mock('./kitView', async (original) => ({
	...(await original<typeof import('./kitView')>()),
	loadKit: vi.fn()
}));

const engines: NullEngine[] = [];
afterEach(() => {
	engines.splice(0).forEach((e) => e.dispose());
	vi.restoreAllMocks();
});

function setup() {
	const engine = new NullEngine();
	engines.push(engine);
	const scene = new Scene(engine);
	let resolve!: (items: KitItems) => void;
	let reject!: (error: Error) => void;
	vi.mocked(loadKit).mockReturnValue(
		new Promise((yes, no) => {
			resolve = yes;
			reject = no;
		})
	);
	const source = proceduralSource(scene, 'source doll', {
		positions: new Float32Array([0, 0, 0, 0.2, 0, 0, 0, 0.45, 0]),
		indices: new Uint32Array([0, 1, 2]),
		colors: new Float32Array(12).fill(1)
	});
	const view = createPickupView(scene, CITY_LOOK);
	const pickups: Pickup[] = [
		{ id: '0.0', kind: 'crystal', building: 0, floor: 0, x: 1, y: 2, z: 3 }
	];
	const frame = (list = pickups, ms = 0) =>
		view.frame(list, ms, new Vector3(1, 3, 4), Vector3.Right(), Vector3.Up());
	const ready = async () => {
		resolve(new Map([['doll/doll', source]]));
		await Promise.resolve();
	};
	const doll = () => scene.meshes.find((m) => m.name.includes('doll/doll')) as Mesh;
	return { scene, view, frame, ready, doll, resolve, reject };
}

describe('doll pickups', () => {
	it('replaces the fallback after loading, animates unchanged pickups and counts their geometry', async () => {
		const s = setup();
		s.frame();
		expect(s.scene.getMeshByName('Protoculture')!.isEnabled()).toBe(true);
		await s.ready();
		s.frame();
		expect(s.doll()).toBeDefined();
		expect(s.scene.getMeshByName('Protoculture')!.isEnabled()).toBe(false);
		expect(s.doll().thinInstanceCount).toBe(1);
		// The doll alone: no glint beside it (#655).
		expect(s.view.stats()).toEqual({ drawCalls: 1, triangles: 1 });
		expect(s.scene.meshes.some((m) => /glint/i.test(m.name))).toBe(false);
		// Babylon caches thinInstanceGetWorldMatrices; inspect the uploaded matrix data instead.
		const first = Array.from(s.doll()._thinInstanceDataStorage.matrixData!);
		s.frame(undefined, 1000);
		const next = s.doll()._thinInstanceDataStorage.matrixData!;
		expect(next[0]).not.toBe(first[0]);
		expect(next[13]).not.toBe(first[13]);
		expect(Math.abs(next[13]! - (2 + PICKUP_LOOK.hover))).toBeLessThanOrEqual(0.051);
		s.frame([]);
		expect(s.view.stats()).toEqual({ drawCalls: 0, triangles: 0 });
		s.view.burst(1, 2, 3);
		s.frame([], 50);
		expect(s.view.stats()).toEqual({ drawCalls: 1, triangles: 16 });
		s.view.dispose();
		expect(s.doll()).toBeUndefined();
	});

	it.each(['reject', 'missing'] as const)('keeps the crystal when loading is %s', async (mode) => {
		const s = setup();
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		if (mode === 'reject') s.reject(new Error('unavailable'));
		else s.resolve(new Map());
		await Promise.resolve();
		await Promise.resolve();
		s.frame();
		expect(s.scene.getMeshByName('Protoculture')!.isEnabled()).toBe(true);
		expect(s.view.stats()).toEqual({ drawCalls: 1, triangles: 12 });
	});

	it('does not create instances if disposed while the kit loads', async () => {
		const s = setup();
		s.view.dispose();
		await s.ready();
		expect(s.doll()).toBeUndefined();
	});

	it('re-places a pickup that keeps its id but moves, doll and crystal alike (#2524)', async () => {
		const s = setup();
		const high: Pickup[] = [
			{ id: '9.r', kind: 'crystal', building: 9, floor: 0, x: 1, y: 40, z: 3 }
		];
		const low: Pickup[] = [{ ...high[0]!, x: 8, y: 2, z: -5 }];
		// Crystal stand-in, before the kit loads.
		s.frame(high);
		const crystal = s.scene.getMeshByName('Protoculture') as Mesh;
		const crystalAt = () => Array.from(crystal._thinInstanceDataStorage.matrixData!.slice(12, 15));
		expect(crystalAt()[1]).toBeCloseTo(40 + PICKUP_LOOK.hover);
		s.frame(low);
		expect(crystalAt()).toEqual([8, expect.closeTo(2 + PICKUP_LOOK.hover), -5]);
		// Doll, after it loads.
		s.frame(high);
		await s.ready();
		s.frame(high);
		const dollAt = () => Array.from(s.doll()._thinInstanceDataStorage.matrixData!.slice(12, 15));
		expect(Math.abs(dollAt()[1]! - (40 + PICKUP_LOOK.hover))).toBeLessThanOrEqual(0.051);
		s.frame(low);
		const [x, y, z] = dollAt();
		expect(x).toBeCloseTo(8, 1);
		expect(Math.abs(y! - (2 + PICKUP_LOOK.hover))).toBeLessThanOrEqual(0.051);
		expect(z).toBeCloseTo(-5, 1);
	});
});
