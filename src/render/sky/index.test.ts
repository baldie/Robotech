import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Effect } from '@babylonjs/core/Materials/effect';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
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

describe('star pixel size', () => {
	it('draws each pass with its own size, even after a smaller target (#166)', () => {
		const scene = new Scene(engine);
		new FreeCamera('eye', Vector3.Zero(), scene);
		const stars = createStars(scene);
		// A square target drawn before the screen, as the canopy's refraction pass is.
		const target = new RenderTargetTexture('square', 256, scene);
		target.renderList = [stars];
		scene.customRenderTargets.push(target);
		let pixel = null as { x: number; y: number } | null;
		const set = Effect.prototype.setVector2;
		vi.spyOn(Effect.prototype, 'setVector2').mockImplementation(function (
			this: Effect,
			name,
			value
		) {
			if (name === 'pixel') pixel = { x: value.x, y: value.y };
			return set.call(this, name, value);
		});
		vi.spyOn(Effect.prototype, 'setFloat2').mockImplementation(function (this: Effect, name, x, y) {
			if (name === 'pixel') pixel = { x, y };
			return this;
		});
		const drawn: { w: number; h: number; pixel: typeof pixel }[] = [];
		stars.onBeforeDrawObservable.add(() =>
			drawn.push({ w: engine.getRenderWidth(), h: engine.getRenderHeight(), pixel })
		);
		for (let i = 0; i < 3; i++) scene.render();

		const sizes = new Set(drawn.map((d) => d.w));
		expect(sizes.size).toBe(2);
		for (const { w, h, pixel } of drawn.slice(2)) {
			const scale = Math.max(1, h / 800);
			expect(pixel).toEqual({ x: (2 * scale) / w, y: (2 * scale) / h });
		}
		scene.dispose();
	});
});
