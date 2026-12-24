// Everything casts by default (#1650): the audit names every visible, opaque
// mesh standing above the ground that neither casts nor carries a reason.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { addFoeCaster, setCraftMeshes } from './casters';
import {
	auditShadows,
	casting,
	castsAgain,
	castShadow,
	cityRigCasts,
	setSunCasting,
	worldCasters,
	noShadow,
	SHADOW_OPT_OUTS,
	shadowOptOut,
	shadowViewOf
} from './shadowPolicy';

const setup = () => {
	const scene = new Scene(new NullEngine());
	const box = (name: string, y = 1) => {
		const m = CreateBox(name, { size: 1 }, scene);
		m.position.y = y;
		m.material = new StandardMaterial(`${name} mat`, scene);
		m.computeWorldMatrix(true);
		return m;
	};
	return { scene, box };
};

const names = (scene: Scene) => auditShadows(scene).map((f) => f.mesh);

describe('shadow policy (#1650)', () => {
	it('names a standing opaque mesh that does not cast, with the view that made it', () => {
		const { scene, box } = setup();
		box('Strike: beacon 0');
		const found = auditShadows(scene);
		expect(found).toEqual([{ mesh: 'Strike: beacon 0', view: 'Strike' }]);
	});

	it('passes a mesh that casts: marked, in a shadow generator, or a registered caster', () => {
		const { scene, box } = setup();
		casting([box('marked')]);
		const sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
		const gen = new ShadowGenerator(64, sun);
		gen.addShadowCaster(box('carrier deck'), false);
		setCraftMeshes(scene, [box('craft')]);
		addFoeCaster(scene, [box('pod')]);
		expect(names(scene)).toEqual([]);
	});

	it('passes a mesh with a reason, or under a node with one', () => {
		const { scene, box } = setup();
		noShadow([box('canopy')], 'glass');
		const ring = new TransformNode('Marker ring', scene);
		box('ring piece').parent = ring;
		noShadow([ring], 'ui');
		expect(names(scene)).toEqual([]);
		expect(shadowOptOut(scene.getMeshByName('canopy')!)?.reason).toBe('glass');
	});

	it('leaves out what draws nothing: disabled, hidden, see-through, flat on the ground, or under it', () => {
		const { scene, box } = setup();
		box('off').setEnabled(false);
		box('hidden').isVisible = false;
		const glass = box('see-through');
		glass.material!.alpha = 0.4;
		CreateGround('street', { width: 10, height: 10 }, scene).material = new StandardMaterial(
			'street mat',
			scene
		);
		box('buried', -2);
		const shadowOnly = box('stand-in');
		shadowOnly.layerMask = 0x10000000;
		expect(names(scene)).toEqual([]);
	});

	it('holds the reasons to the fixed list, and a cost opt-out to its number', () => {
		const { box } = setup();
		expect([...SHADOW_OPT_OUTS]).toEqual([
			'glass',
			'vfx',
			'ui',
			'ground',
			'sky',
			'interior-only',
			'unseen',
			'perf'
		]);
		expect(() => noShadow([box('cheap')], 'perf')).toThrow(/cost/);
		expect(() => noShadow([box('cheap2')], 'perf', '0.4 ms a frame on a phone')).not.toThrow();
	});

	it('takes the view from the name before its colon or its first word', () => {
		expect(shadowViewOf('Strike: beacon 0')).toBe('Strike');
		expect(shadowViewOf('pilot.body')).toBe('pilot.body');
		expect(shadowViewOf('Destroid leg')).toBe('Destroid');
	});
});

describe('castShadow, the one way in (#1650)', () => {
	it('registers for the city rig and the sun, before or after the sun is set, until disposed', () => {
		const { scene, box } = setup();
		const sun: string[] = [];
		const early = box('Tram 0');
		castShadow(scene, [early]);
		setSunCasting(scene, (meshes) => sun.push(...meshes.map((m) => m.name)));
		const late = box('Hangar: leaf -');
		castShadow(scene, [late, late]);
		expect(sun).toEqual(['Tram 0', 'Hangar: leaf -']);
		expect([...worldCasters(scene)].map((m) => m.name)).toEqual(['Tram 0', 'Hangar: leaf -']);
		expect(names(scene)).toEqual([]);
		late.dispose();
		expect([...worldCasters(scene)].map((m) => m.name)).toEqual(['Tram 0']);
	});

	it('sends them to the sun only where no city rig runs (review of #1663)', () => {
		const { scene, box } = setup();
		const sun = new Set<string>();
		const before = box('Tram 0');
		castShadow(scene, [before]);
		setSunCasting(
			scene,
			(meshes) => meshes.forEach((m) => sun.add(m.name)),
			(meshes) => meshes.forEach((m) => sun.delete(m.name))
		);
		expect([...sun]).toEqual(['Tram 0']);
		// The city's rig starts: what the sun took leaves it, and nothing new goes there.
		const release = cityRigCasts(scene);
		expect([...sun]).toEqual([]);
		const during = box('Billboard 0');
		castShadow(scene, [during]);
		expect([...sun]).toEqual([]);
		expect([...worldCasters(scene)].map((m) => m.name)).toEqual(['Tram 0', 'Billboard 0']);
		expect(names(scene)).toEqual([]);
		// The rig goes: the sun takes them all again.
		release();
		expect([...sun].sort()).toEqual(['Billboard 0', 'Tram 0']);
		const after = box('Hatch rim');
		castShadow(scene, [after]);
		expect(sun.has('Hatch rim')).toBe(true);
	});

	it('gives nothing to a sun set while the city rig already runs', () => {
		const { scene, box } = setup();
		const release = cityRigCasts(scene);
		castShadow(scene, [box('Tram 0')]);
		const sun: string[] = [];
		setSunCasting(scene, (meshes) => sun.push(...meshes.map((m) => m.name)));
		castShadow(scene, [box('Tram 1')]);
		expect(sun).toEqual([]);
		release();
		expect(sun.sort()).toEqual(['Tram 0', 'Tram 1']);
	});

	it('lifts an opt-out: the pilot back on their feet from the car seat', () => {
		const { scene, box } = setup();
		const pilot = box('Pilot body');
		noShadow([pilot], 'interior-only');
		expect(names(scene)).toEqual([]);
		castsAgain([pilot]);
		expect(names(scene)).toEqual(['Pilot body']);
	});
});
