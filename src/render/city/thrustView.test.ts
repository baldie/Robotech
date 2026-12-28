// The pink ball of thrust an Invid Scout flies on (#3301).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, describe, expect, it } from 'vitest';
import { FLY, type Flight } from '../../core/earth/scoutFly';
import type { Scout } from '../../core/earth/scout';
import { overlayKindOf, OVERLAYS } from '../coplanar';
import { auditShadows } from '../shadowPolicy';
import { scoutIn } from './scoutShow';
import { BALL, createThrustView } from './thrustView';

const engine = new NullEngine();
afterAll(() => engine.dispose());
const flat = () => 0;

/** One flying `up` metres over the ground at the middle, facing +z. */
const flier = (flight: Partial<Flight>, up = 5, id = 1): Scout => {
	const { scout } = scoutIn('fly', 1);
	const position = { x: 0, y: up, z: 0 };
	return {
		...scout,
		id,
		position,
		before: { position, heading: 0 },
		flight: { ...scout.flight!, ...flight }
	};
};
/** Where each of a pool's is, and how big. */
const drawn = (mesh: Mesh) => {
	// Babylon's own copy: `thinInstanceGetWorldMatrices` keeps the first frame's.
	const at = mesh._thinInstanceDataStorage.matrixData!;
	return Array.from({ length: mesh.isEnabled() ? mesh.thinInstanceCount : 0 }, (_, k) => {
		const [scale, place] = [new Vector3(), new Vector3()];
		Matrix.FromArray(at, k * 16).decompose(scale, undefined, place);
		return { at: place, size: scale.x, even: Math.abs(scale.x - scale.y) < 1e-6 };
	});
};

describe('the ball of thrust (#3301)', () => {
	const setUp = () => {
		const scene = new Scene(engine);
		const view = createThrustView(scene);
		return { scene, view, ball: view.meshes[0]!, light: view.meshes[1]! };
	};

	it('is one ball at the middle of its back, high enough to show over its shell', () => {
		const { view, ball } = setUp();
		view.frame([flier({})], 1, flat);
		const [b, ...more] = drawn(ball);
		expect(more).toEqual([]);
		expect(b!.at.x).toBeCloseTo(0, 2);
		expect(b!.at.z).toBeLessThan(-1);
		// The shell's top is 2.5 m over its feet.
		expect(b!.at.y - 5 + BALL.r).toBeGreaterThan(2.7);
	});

	it('swells as it gets ready, stays the same all the way, and goes out once it is down', () => {
		const { view, ball } = setUp();
		const size = (f: Partial<Flight>) => {
			view.frame([flier(f)], 1, flat);
			return drawn(ball)[0]?.size ?? 0;
		};
		const full = size({ phase: 'air', ms: 10 });
		const swells = [0.25, 0.5, 0.75].map((k) => size({ phase: 'swell', ms: k * FLY.swellMs }));
		expect(swells).toEqual([...swells].sort((a, b) => a - b));
		expect(swells[0]).toBeGreaterThan(0);
		expect(swells[2]).toBeLessThan(full);
		expect(size({ phase: 'air', ms: 4000 })).toBe(full);
		expect(size({ phase: 'out', ms: FLY.outMs / 2 })).toBeLessThan(full);
		expect(size({ phase: 'out', ms: FLY.outMs })).toBe(0);
	});

	it('is gone at once from one that is not flying', () => {
		const { view, ball, light } = setUp();
		view.frame([flier({})], 1, flat);
		const dead = { ...flier({}) } as { flight?: Flight } & Scout;
		delete (dead as { flight?: Flight }).flight;
		view.frame([dead], 1, flat);
		expect(ball.isEnabled() || light.isEnabled()).toBe(false);
	});

	it('lights the ground under it, the more the nearer, and none from high up', () => {
		const { view, light } = setUp();
		const strength = (up: number) => {
			view.frame([flier({}, up)], 1, flat);
			return light.isEnabled() ? view.lit(0) : 0;
		};
		expect(strength(0.5)).toBeGreaterThan(strength(3));
		expect(strength(3)).toBeGreaterThan(0);
		expect(strength(BALL.light.high)).toBe(0);
		// On a roof it is the roof that it lights.
		view.frame([flier({}, 6)], 1, () => 6);
		expect(drawn(light)[0]!.at.y).toBeCloseTo(6.05, 2);
	});

	it('lays its light over the road and its paint, never flickering through them', () => {
		const { light } = setUp();
		expect(overlayKindOf(light.material)).toBe('thrustLight');
		expect(OVERLAYS.thrustLight.on).toContain('lanePaint');
	});

	it('is a star high in the sky (#3431): comes on slowly, grows, and is an ordinary ball as it lands', () => {
		const { scene, view, ball } = setUp();
		// From a phone's distance: the main street to a landing out on the sand.
		scene.activeCamera = new FreeCamera('eye', new Vector3(0, 2, 420), scene);
		scene.activeCamera.computeWorldMatrix();
		const at = (ms: number, leftMs: number, up: number, kind?: 'soldier') => {
			const s = flier({ phase: 'air', ms, sky: { leftMs } }, up);
			view.frame([kind ? { ...s, kind } : s], 1, flat);
			const [b] = drawn(ball);
			return b ? b.size / Vector3.Distance(b.at, new Vector3(0, 2, 420)) : 0;
		};
		const [first, soon, high, middle, end] = [
			at(20, 32_000, 330),
			at(3000, 29_000, 300),
			at(8000, 24_000, 250),
			at(16_000, 16_000, 170),
			at(32_000, 0, 0)
		];
		// It never pops in.
		expect(first).toBeLessThan(0.0002);
		expect(soon).toBeGreaterThan(0.003);
		expect(high).toBeGreaterThan(soon);
		expect(middle).toBeGreaterThan(high);
		// A phone held sideways has about 390 points to a radian: some three across at the least.
		expect(soon * 2 * 390).toBeGreaterThan(3);
		expect(end).toBeLessThan(middle);
		// A Soldier has one as well.
		expect(at(8000, 24_000, 250, 'soldier')).toBeGreaterThan(0.003);
	});

	it('draws every one of a wave in two draws, from what it made at load (#3283)', () => {
		const { scene, view, ball } = setUp();
		const meshes = scene.meshes.length;
		const materials = scene.materials.length;
		expect(scene.meshes.some((m) => m.isEnabled())).toBe(false);
		// What the load's precompile takes for an empty pool: drawn instanced from the first.
		for (const m of view.meshes) expect(m.isVerticesDataPresent('world0')).toBe(true);
		view.frame(
			Array.from({ length: 12 }, (_, k) => flier({}, 5, k + 1)),
			1,
			flat
		);
		expect(drawn(ball)).toHaveLength(12);
		expect(drawn(ball).every((b) => b.even)).toBe(true);
		expect([scene.meshes.length, scene.materials.length]).toEqual([meshes, materials]);
		expect(auditShadows(scene)).toEqual([]);
		view.dispose();
		expect(scene.meshes).toEqual([]);
	});
});
