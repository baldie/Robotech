import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SDF1_BREACH } from '../../core/mission/breach';
import { WORLD_GROUP } from '../groups';
import { breachRank, createBreach } from './index';

let engine: NullEngine;
let scene: Scene;
const options = { lowPower: false, reducedMotion: false };

function stencil(enabled: boolean) {
	Object.defineProperty(engine, 'isStencilEnable', { get: () => enabled, configurable: true });
}

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
	stencil(true);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

const mesh = (name: string): AbstractMesh => {
	const found = scene.getMeshByName(name);
	if (!found) throw new Error(`no mesh ${name}`);
	return found;
};
const material = (name: string): Material => mesh(name).material!;
/** The opaque order the breach sets for the world group, if any (Babylon keeps it private). */
const customOrder = () =>
	(
		scene.renderingManager as unknown as {
			_customOpaqueSortCompareFn: Record<number, unknown>;
		}
	)._customOpaqueSortCompareFn[WORLD_GROUP];

describe('createBreach, torn', () => {
	it('writes the hole into the stencil without colour or depth', () => {
		createBreach(scene, 'torn', options);
		const hole = material('Breach');
		expect(hole.disableColorWrite).toBe(true);
		expect(hole.disableDepthWrite).toBe(true);
		expect(hole.stencil.enabled).toBe(true);
		expect(hole.stencil.func).toBe(Constants.ALWAYS);
		expect(hole.stencil.funcRef).toBe(1);
		expect(hole.stencil.opStencilDepthPass).toBe(Constants.REPLACE);
		expect(hole.stencil.opDepthFail).toBe(Constants.KEEP);
	});

	it('resets depth only inside the hole, and draws the city only there', () => {
		createBreach(scene, 'torn', options);
		const reset = material('Breach depth reset');
		expect(reset.disableColorWrite).toBe(true);
		expect(reset.disableDepthWrite).toBe(false);
		expect(reset.depthFunction).toBe(Constants.ALWAYS);
		for (const name of [
			'Breach depth reset',
			'Breach floor',
			'Breach hold',
			'Breach backdrop',
			'Breach towers'
		]) {
			const s = material(name).stencil;
			expect(s.enabled).toBe(true);
			expect(s.func).toBe(Constants.EQUAL);
			expect(s.funcRef).toBe(1);
			expect(s.opStencilDepthPass).toBe(Constants.KEEP);
		}
	});

	it('draws the hole, then the reset, then the city, then the lip, after the rest of the world', () => {
		createBreach(scene, 'torn', options);
		const hull = scene.getMeshByName('Breach floor')!.clone('hull stand-in', null)!;
		const rank = (name: string) => breachRank(mesh(name));
		expect(breachRank(hull)).toBe(0);
		expect(rank('Breach')).toBeGreaterThan(0);
		expect(rank('Breach depth reset')).toBeGreaterThan(rank('Breach'));
		for (const city of ['Breach floor', 'Breach hold', 'Breach backdrop', 'Breach towers']) {
			expect(rank(city)).toBeGreaterThan(rank('Breach depth reset'));
			expect(rank('Breach flange')).toBeGreaterThan(rank(city));
		}
		expect(rank('Breach plates')).toBe(rank('Breach flange'));
		expect(customOrder()).toBeTypeOf('function');
	});

	it('names the stencilled meshes, so the canopy pass can leave them out', () => {
		const view = createBreach(scene, 'torn', options);
		const names = view.masked.map((m) => m.name).sort();
		expect(names).toEqual(
			[
				'Breach',
				'Breach depth reset',
				'Breach floor',
				'Breach hold',
				'Breach backdrop',
				'Breach towers'
			].sort()
		);
	});
});

function expectTheOldBox(masked: readonly AbstractMesh[]) {
	const portal = mesh('Breach');
	portal.computeWorldMatrix(true);
	const size = portal.getBoundingInfo().boundingBox.extendSizeWorld;
	// 300 x 200 m, standing in the plane x = centre.x.
	expect(size.x).toBeCloseTo(0, 3);
	expect(size.z * 2).toBeCloseTo(SDF1_BREACH.halfWidth * 2, 3);
	expect(size.y * 2).toBeCloseTo(SDF1_BREACH.halfHeight * 2, 3);
	expect(portal.position.x).toBe(SDF1_BREACH.center.x);
	expect(portal.material).toBeInstanceOf(StandardMaterial);
	expect(portal.material!.stencil.enabled).toBe(false);
	expect(masked).toEqual([]);
	expect(scene.getMeshByName('Breach towers')).toBeNull();
	expect(customOrder()).toBeUndefined();
}

describe('createBreach, box', () => {
	it('?breach=off builds exactly the old plane, with no custom draw order', () => {
		const view = createBreach(scene, 'box', options);
		expectTheOldBox(view.masked);
	});

	it('falls back to the box where there is no stencil buffer (#201 review)', () => {
		stencil(false);
		const view = createBreach(scene, 'torn', options);
		expectTheOldBox(view.masked);
	});
});
