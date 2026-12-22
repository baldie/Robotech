import { Constants } from '@babylonjs/core/Engines/constants';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NEW_SDF1_LAYOUT } from '../../core/mission/breach';
import { WORLD_GROUP } from '../groups';
import { breachRank, createBreach } from './index';

const { breach: SDF1_BREACH } = NEW_SDF1_LAYOUT;

let engine: NullEngine;
let scene: Scene;
const options = { lowPower: false, reducedMotion: false };

/**
 * Builds the breach against a WebGL context whose real attributes say whether
 * it got a stencil buffer, then puts NullEngine's own context back for drawing.
 */
function build(look: 'torn' | 'box', stencil = true, doors = false, reducedMotion = false) {
	const holder = engine as unknown as { _gl: unknown };
	const own = holder._gl;
	holder._gl = { getContextAttributes: () => ({ stencil }) };
	try {
		return createBreach(scene, look, { ...options, reducedMotion, doors });
	} finally {
		holder._gl = own;
	}
}

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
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
		build('torn');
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
		build('torn');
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
		build('torn');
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

	it('stops watching for the camera once the textures are in (#201 review)', async () => {
		new FreeCamera('eye', new Vector3(0, 0, -5750), scene);
		const view = build('torn');
		const watching = scene.onBeforeRenderObservable.observers.length;
		// One texture job a frame; NullEngine has no canvas, so each settles at once.
		for (let i = 0; i < 5; i++) scene.render();
		await view.ready;
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(scene.onBeforeRenderObservable.observers.length).toBe(watching - 1);
	});

	it('names the stencilled meshes, so the canopy pass can leave them out', () => {
		const view = build('torn');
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
	// 150 x 100 m, standing in the portal plane, across the normal (+Z since #391).
	expect(SDF1_BREACH.normal).toEqual({ x: 0, y: 0, z: 1 });
	expect(size.z).toBeCloseTo(0, 3);
	expect(size.x * 2).toBeCloseTo(SDF1_BREACH.halfWidth * 2, 3);
	expect(size.y * 2).toBeCloseTo(SDF1_BREACH.halfHeight * 2, 3);
	expect(portal.position.z).toBe(SDF1_BREACH.center.z);
	expect(portal.material).toBeInstanceOf(StandardMaterial);
	expect(portal.material!.stencil.enabled).toBe(false);
	expect(masked).toEqual([]);
	expect(scene.getMeshByName('Breach towers')).toBeNull();
	expect(customOrder()).toBeUndefined();
}

describe('createBreach, box', () => {
	it('?breach=off builds exactly the old plane, with no custom draw order', () => {
		const view = build('box');
		expectTheOldBox(view.masked);
	});

	it('falls back to the box when the context got no stencil buffer, whatever was asked for (#201 review)', () => {
		// The engine asked for one (the default), so isStencilEnable still says yes.
		expect(engine.isStencilEnable).toBe(true);
		const view = build('torn', false);
		expectTheOldBox(view.masked);
	});
});

describe('the doors behind the craft (#200)', () => {
	const doorNames = ['Breach door left', 'Breach door right'];

	it('are not built without the autopilot', () => {
		const view = build('torn');
		for (const name of doorNames) expect(scene.getMeshByName(name)).toBeNull();
		expect(view.masked.some((m) => m.name.startsWith('Breach door'))).toBe(false);
	});

	it('draw only through the hole, after the city and before the lip, and stay out of the canopy pass', () => {
		const view = build('torn', true, true);
		for (const name of doorNames) {
			const s = material(name).stencil;
			expect(s.enabled).toBe(true);
			expect(s.func).toBe(Constants.EQUAL);
			expect(s.funcRef).toBe(1);
			expect(breachRank(mesh(name))).toBeGreaterThan(breachRank(mesh('Breach towers')));
			expect(breachRank(mesh(name))).toBeLessThan(breachRank(mesh('Breach flange')));
			expect(view.masked).toContain(mesh(name));
		}
	});

	it('hide while open and slide shut to meet in the middle', () => {
		const view = build('torn', true, true);
		const left = mesh('Breach door left');
		const right = mesh('Breach door right');
		expect(left.isEnabled()).toBe(false);
		view.doors(0.5);
		expect(left.isEnabled()).toBe(true);
		// Across the opening is cross(normal, up): world -x here (breach.ts: normal +z, up +y).
		expect(left.position.x).toBeGreaterThan(0);
		expect(right.position.x).toBeLessThan(0);
		view.doors(1);
		expect(left.position.length()).toBe(0);
		expect(right.position.length()).toBe(0);
	});

	it('draws the craft after the city once asked', () => {
		const view = build('torn', true, true);
		const craft = mesh('Breach floor').clone('craft stand-in', null)!;
		view.drawOver([craft]);
		expect(breachRank(craft)).toBeGreaterThan(breachRank(mesh('Breach door left')));
		expect(breachRank(craft)).toBeGreaterThan(breachRank(mesh('Breach flange')));
	});

	it('are nothing on the plain plane', () => {
		const view = build('box', true, true);
		view.doors(1);
		expect(scene.getMeshByName('Breach door left')).toBeNull();
	});
});

describe('the breach effects inside the city (#253 review)', () => {
	it('stop when the breach is put away, and come back with it', () => {
		const { center: c, normal: n } = SDF1_BREACH;
		new FreeCamera('eye', new Vector3(c.x + n.x * 200, c.y + n.y * 200, c.z + n.z * 200), scene);
		const view = build('torn');
		scene.render();
		// Emitting: started and not stopped (a stopped system stays "started" in Babylon).
		const stopped = (p: unknown) => (p as { _stopped: boolean })._stopped;
		const started = () => scene.particleSystems.filter((p) => p.isStarted() && !stopped(p)).length;
		expect(scene.particleSystems.length).toBeGreaterThan(0);
		expect(started()).toBe(scene.particleSystems.length);
		view.effects(false);
		scene.render();
		expect(started()).toBe(0);
		scene.render();
		expect(started()).toBe(0);
		view.effects(true);
		scene.render();
		expect(started()).toBe(scene.particleSystems.length);
	});

	it('the plain plane has none, and takes the call', () => {
		expect(() => build('box').effects(false)).not.toThrow();
	});
});

describe('the breach sparks under reduced motion (#2511)', () => {
	it('the tear gives no flash, so the steady trickle is left running', () => {
		const { center: c, normal: n } = SDF1_BREACH;
		new FreeCamera('eye', new Vector3(c.x + n.x * 200, c.y + n.y * 200, c.z + n.z * 200), scene);
		const view = build('torn', true, false, true);
		scene.render();
		view.burst();
		scene.render();
		const sparks = scene.particleSystems.find((p) => p.name === 'Breach sparks')!;
		// A manual count other than -1 makes Babylon ignore emitRate for good.
		expect(sparks.manualEmitCount).toBe(-1);
		expect(sparks.emitRate).toBeGreaterThan(0);
	});
});
