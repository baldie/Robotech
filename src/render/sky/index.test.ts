import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStars, starRadius } from './index';
import { SKY } from './starfield';

// NullEngine has no GPU cube texture.
vi.mock('../cube', () => ({ bakeCube: () => ({ isReady: () => true }) }));

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
});
afterEach(() => engine.dispose());

describe('createStars', () => {
	it('builds one quad per star over the painted backdrop', () => {
		const scene = new Scene(engine);
		new FreeCamera('eye', Vector3.Zero(), scene);
		const stars = createStars(scene);
		expect(stars.getTotalVertices()).toBe(SKY.count * 4);
		expect(stars.getTotalIndices()).toBe(SKY.count * 6);
		expect(stars.infiniteDistance).toBe(true);
		expect(scene.getMeshByName('backdrop')).not.toBeNull();
		// 16-bit indices, which every device can draw.
		expect(SKY.count * 4).toBeLessThanOrEqual(65535);
		expect(stars.getIndices()).toBeInstanceOf(Uint16Array);
		// First in the transparent queue, so the sky never covers an effect.
		expect(stars.alphaIndex).toBeLessThan(-1e9);
		scene.render();
		scene.dispose();
	});

	it('refuses a star count that would overflow 16-bit indices', () => {
		const scene = new Scene(engine);
		expect(() => createStars(scene, { ...SKY, count: 16384 })).toThrow(/16-bit/);
		scene.dispose();
	});
});

describe('star sizing', () => {
	it('never draws a star below about two pixels across', () => {
		expect(starRadius(0)).toBeGreaterThanOrEqual(0.8);
		expect(starRadius(1)).toBeGreaterThan(starRadius(0.5));
	});
});
