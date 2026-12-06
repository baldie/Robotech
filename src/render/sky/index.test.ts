import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStars, glintLength, starRadius } from './index';
import { LOOKS } from './looks';

// NullEngine has no GPU cube texture.
vi.mock('./cube', () => ({ bakeCube: () => ({ isReady: () => true }) }));

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
});
afterEach(() => engine.dispose());

describe('createStars', () => {
	it('builds one quad per star, plus a backdrop where the look has one', () => {
		for (const look of Object.values(LOOKS)) {
			const scene = new Scene(engine);
			new FreeCamera('eye', Vector3.Zero(), scene);
			const stars = createStars(scene, look);
			expect(stars.getTotalVertices()).toBe(look.count * 4);
			expect(stars.getTotalIndices()).toBe(look.count * 6);
			expect(stars.infiniteDistance).toBe(true);
			expect(scene.getMeshByName('backdrop') !== null).toBe(look.backdrop !== 'none');
			// 16-bit indices, which every device can draw.
			expect(look.count * 4).toBeLessThanOrEqual(65535);
			expect(stars.getIndices()).toBeInstanceOf(Uint16Array);
			// First in the transparent queue, so the sky never covers an effect.
			expect(stars.alphaIndex).toBeLessThan(-1e9);
			scene.render();
			scene.dispose();
		}
	});

	it('refuses a star count that would overflow 16-bit indices', () => {
		const scene = new Scene(engine);
		expect(() => createStars(scene, { ...LOOKS.a, count: 16384 })).toThrow(/16-bit/);
		scene.dispose();
	});
});

describe('star sizing', () => {
	it('never draws a star below about two pixels across', () => {
		expect(starRadius(0)).toBeGreaterThanOrEqual(0.8);
		expect(starRadius(1)).toBeGreaterThan(starRadius(0.5));
	});

	it('glints only the brightest stars, and only in looks that want them', () => {
		expect(glintLength(1, LOOKS.a)).toBe(0);
		expect(glintLength(0.5, LOOKS.c)).toBe(0);
		expect(glintLength(0.9, LOOKS.c)).toBeGreaterThan(0);
		expect(glintLength(1, LOOKS.c)).toBeGreaterThan(glintLength(0.9, LOOKS.c));
	});
});
