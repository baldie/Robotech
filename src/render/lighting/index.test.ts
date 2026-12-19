import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLighting, swapStandIns } from '.';
import type { CasterStandIn } from './standIn';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIGHTINGS, SUN_DIRECTION } from './looks';

// NullEngine has no GPU cube texture.
vi.mock('../cube', () => ({ bakeCube: () => null }));

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

describe('createLighting', () => {
	it('keeps the setup before #77 for ?light=off', () => {
		const lighting = createLighting(scene, LIGHTINGS.off);
		expect(scene.lights.map((l) => l.name)).toEqual(['key']);
		expect(scene.lights[0]).toBeInstanceOf(HemisphericLight);
		expect(scene.environmentIntensity).toBe(0.85);
		expect(scene.imageProcessingConfiguration.toneMappingEnabled).toBe(false);
		expect(lighting.shadows).toBeNull();
	});

	it('shines the sun along SUN_DIRECTION, tone mapped with ACES', () => {
		createLighting(scene, LIGHTINGS.a);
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
		createLighting(scene, LIGHTINGS.a);
		expect(scene.lights.map((l) => l.name)).toEqual(['sun', 'fill', 'rim']);
		const other = new Scene(engine);
		createLighting(other, LIGHTINGS.b);
		expect(other.lights.map((l) => l.name)).toEqual(['sun']);
	});

	it('draws no shadows where cascades are unsupported, and shading is then a no-op', () => {
		// NullEngine reports no cascaded shadow support, like WebGL 1.
		const lighting = createLighting(scene, LIGHTINGS.a);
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

describe('swapStandIns (#2171)', () => {
	function craft(
		name: string,
		moving = false
	): {
		parts: Mesh[];
		standIn: Mesh;
		entry: CasterStandIn;
	} {
		const parts = [new Mesh(`${name}-a`, scene), new Mesh(`${name}-b`, scene)];
		const standIn = new Mesh(`${name}-standIn`, scene);
		return {
			parts,
			standIn,
			entry: {
				get mesh() {
					return moving ? null : standIn;
				},
				parts: new Set<AbstractMesh>(parts),
				dispose: () => standIn.dispose()
			}
		};
	}

	it('returns null when no stand-in is ready so the shadow map draws its live list', () => {
		const moving = craft('hero', true);
		const out: AbstractMesh[] = [];
		expect(swapStandIns(moving.parts, [], out)).toBeNull();
		expect(swapStandIns(moving.parts, [moving.entry], out)).toBeNull();
	});

	it('merges every held craft while leaving a mid-transform craft on its live parts', () => {
		const hero = craft('hero');
		const heldRemote = craft('mp-1');
		const movingRemote = craft('mp-2', true);
		const cutout = new Mesh('alpha-cutout', scene);
		const renderList: AbstractMesh[] = [
			...hero.parts,
			cutout,
			...heldRemote.parts,
			...movingRemote.parts
		];
		const out: AbstractMesh[] = [];
		const swapped = swapStandIns(
			renderList,
			[hero.entry, heldRemote.entry, movingRemote.entry],
			out
		);
		expect(swapped).toEqual([cutout, ...movingRemote.parts, hero.standIn, heldRemote.standIn]);
	});

	it('omits a stand-in whose root is disabled without bringing back its disabled parts', () => {
		const hero = craft('hero');
		const hiddenRemote = craft('mp-hidden');
		hiddenRemote.standIn.setEnabled(false);
		const out: AbstractMesh[] = [];
		const swapped = swapStandIns(
			[...hero.parts, ...hiddenRemote.parts],
			[hero.entry, hiddenRemote.entry],
			out
		);
		expect(swapped).toEqual([hero.standIn]);
	});
});
