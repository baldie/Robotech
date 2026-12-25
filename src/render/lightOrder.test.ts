// The first change of form after flying into a city links no shader (#3027): the craft's
// merged copies, made then, ask for the very text its parts compiled behind the card.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cityLayout } from '../core/city/layout';
import { loadArrivalCity } from './arrival/index';
import { createCity } from './city/index';
import { CITY_LOOK } from './city/looks';
import { createCraftSnapshot, narrowIndices } from './craftSnapshot';
import { tagWorld } from './groups';

let engine: NullEngine;
let scene: Scene;
let pivot: TransformNode;
let parts: Mesh[];
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 2, -10), scene);
	vi.spyOn(BaseTexture.prototype, 'isReady').mockReturnValue(true);
	// Space's three lights, and a craft that has drawn under them.
	for (const n of ['sun', 'key', 'rim']) new HemisphericLight(n, Vector3.Up(), scene);
	pivot = new TransformNode('pivot', scene);
	const paint = new PBRMaterial('paint', scene);
	parts = ['wing', 'fin'].map((name) => {
		const mesh = CreateBox(name, {}, scene);
		mesh.material = paint;
		mesh.parent = pivot;
		return mesh;
	});
	narrowIndices(parts);
	tagWorld(parts);
	scene.render();
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
	vi.restoreAllMocks();
});

const compiled = () =>
	Object.keys(
		(engine as unknown as { _compiledEffects: Record<string, unknown> })._compiledEffects
	);
const pbr = () => compiled().filter((key) => key.startsWith('pbr'));

/** The PBR programs the craft's merged copies link that its own parts do not hold. */
function linkedByTheCopies(): string[] {
	scene.render();
	const before = new Set(pbr());
	expect(before.size, 'the parts themselves are compiled').toBeGreaterThan(0);
	createCraftSnapshot(scene, pivot, pivot, parts);
	scene.render();
	return pbr().filter((key) => !before.has(key));
}

it('in a city a multiplayer join builds', () => {
	createCity(scene, cityLayout(3), { lowPower: true, look: CITY_LOOK });
	expect(parts[0]!.lightSources, 'the city lights the craft too').toHaveLength(4);
	expect(linkedByTheCopies()).toHaveLength(0);
});

it('in the city flown into from space, built dark and shown frames later', () => {
	const city = loadArrivalCity(scene, '?cityseed=3', { lowPower: true, graze: {} as never });
	scene.render();
	city.show(true);
	expect(parts[0]!.lightSources, 'the city lights the craft too').toHaveLength(4);
	expect(linkedByTheCopies()).toHaveLength(0);
});

it('leaves alone a shader no light changes, which only its one mesh holds', () => {
	const puff = CreateBox('puff', {}, scene);
	puff.material = new ShaderMaterial(
		'puff',
		scene,
		{ vertexSource: 'void main() {}', fragmentSource: 'void main() {}' },
		{ attributes: ['position'], uniforms: [] }
	);
	tagWorld([puff]);
	scene.render();
	const own = puff.subMeshes[0]!.effect;
	expect(own, 'the puff has a shader').toBeTruthy();
	createCity(scene, cityLayout(3), { lowPower: true, look: CITY_LOOK });
	expect(puff.subMeshes[0]!.effect).toBe(own);
});
