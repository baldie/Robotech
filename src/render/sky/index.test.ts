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
			scene.render();
			scene.dispose();
		}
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
