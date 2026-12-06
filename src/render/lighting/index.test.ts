import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLighting } from '.';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIGHTINGS, SUN_DIRECTION } from './looks';

// NullEngine has no GPU cube texture.
vi.mock('../environment', () => ({
	neutralEnvironment: () => null,
	environmentCube: () => null
}));

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

describe('createLighting', () => {
	it('keeps the setup before #77 for ?light=off', () => {
		const lighting = createLighting(scene, 'nebula', LIGHTINGS.off);
		expect(scene.lights.map((l) => l.name)).toEqual(['key']);
		expect(scene.lights[0]).toBeInstanceOf(HemisphericLight);
		expect(scene.environmentIntensity).toBe(0.85);
		expect(scene.imageProcessingConfiguration.toneMappingEnabled).toBe(false);
		expect(lighting.shadows).toBeNull();
	});

	it('shines the sun along SUN_DIRECTION, tone mapped with ACES', () => {
		createLighting(scene, 'nebula', LIGHTINGS.a);
		const sun = scene.getLightByName('sun') as DirectionalLight;
		expect(sun).toBeInstanceOf(DirectionalLight);
		const d = sun.direction.normalizeToNew();
		expect([d.x, d.y, d.z].map((c, i) => c + SUN_DIRECTION[i]!)).toEqual([
			expect.closeTo(0, 6),
			expect.closeTo(0, 6),
			expect.closeTo(0, 6)
		]);
		const processing = scene.imageProcessingConfiguration;
		expect(processing.toneMappingEnabled).toBe(true);
		expect(processing.toneMappingType).toBe(ImageProcessingConfiguration.TONEMAPPING_ACES);
	});

	it('gives A a fill and a rim, and B the sun alone', () => {
		createLighting(scene, 'nebula', LIGHTINGS.a);
		expect(scene.lights.map((l) => l.name)).toEqual(['sun', 'fill', 'rim']);
		const other = new Scene(engine);
		createLighting(other, 'nebula', LIGHTINGS.b);
		expect(other.lights.map((l) => l.name)).toEqual(['sun']);
	});

	it('draws no shadows where cascades are unsupported, and shading is then a no-op', () => {
		// NullEngine reports no cascaded shadow support, like WebGL 1.
		const lighting = createLighting(scene, 'nebula', LIGHTINGS.a);
		expect(lighting.shadows).toBeNull();
		expect(() => lighting.shade([])).not.toThrow();
	});

	it('splits the cascades by shadowSplits, so the fighter keeps a tight first cascade (#125 review)', () => {
		// NullEngine cannot build a shadow map, so this reads the source.
		const source = readFileSync(join(import.meta.dirname, 'index.ts'), 'utf8');
		expect(source).toContain('const split = shadowSplits(budget.cascades);');
		expect(source).toContain('shadows.shadowMaxZ = split.range;');
		expect(source).toContain('shadows.lambda = split.lambda;');
		expect(source.match(/shadows\.lambda =/g)).toHaveLength(1);
		expect(source.match(/shadows\.shadowMaxZ =/g)).toHaveLength(1);
	});
});
