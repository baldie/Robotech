import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Material } from '@babylonjs/core/Materials/material';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChaseView } from '../core/camera/chase';
import { defaultGrazeTuning } from '../core/collision/graze';
import { sdf1Proxies } from '../core/collision/sdf1';
import { ARC, arcSparks, createGrazeFeedback } from './graze';
import { WORLD_GROUP } from './groups';

const view: ChaseView = {
	eye: { x: 0, y: 8, z: -32 },
	target: { x: 0, y: 0, z: 0 },
	up: { x: 0, y: 1, z: 0 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
};
const contact = { point: { x: 1, y: 2, z: 3 }, normal: { x: 0, y: 0, z: -1 }, impactSpeed: 200 };
let engine: NullEngine;
let scene: Scene;

beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});

afterEach(() => {
	vi.restoreAllMocks();
	engine.dispose();
});

function lit() {
	return scene.meshes.filter((m) => m.name.startsWith('Graze spark') && m.isEnabled());
}

describe('graze feedback', () => {
	it('draws sparks and proxy outlines with the world, never behind the backdrop (#69)', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		feedback.showProxies(true);
		expect(scene.meshes.length).toBeGreaterThan(sdf1Proxies.length);
		for (const mesh of scene.meshes) expect(mesh.renderingGroupId).toBe(WORLD_GROUP);
	});

	it('shows nothing and leaves the camera alone until something is hit', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		expect(feedback.frame(view, 16)).toBe(view);
		expect(lit()).toHaveLength(0);
	});

	it('shakes another view, the on-foot camera, as the last frame left it, without advancing it (#960)', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		const foot = { ...view, eye: { x: 0, y: 1.9, z: -3 }, floor: 0 };
		expect(feedback.shake(foot)).toBe(foot);
		feedback.jolt(2.2);
		const chase = feedback.frame(view, 16);
		const shaken = feedback.shake(foot);
		expect(shaken.target).not.toEqual(foot.target);
		expect(shaken.floor).toBe(0);
		// The same offset the chase view took, and asking twice does not move it on.
		expect(shaken.target).toEqual(chase.target);
		expect(feedback.shake(foot)).toEqual(shaken);
		for (let i = 0; i < 200; i++) feedback.frame(view, 16);
		expect(feedback.shake(foot)).toBe(foot);
	});

	it('flashes at the contact point and shakes the aim, then both fade', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		feedback.contact(contact);
		expect(feedback.frame(view, 16).target).not.toEqual(view.target);
		expect(lit().map((m) => m.position.asArray())).toEqual([[1, 2, 3]]);
		for (let i = 0; i < 120; i++) feedback.frame(view, 16);
		expect(lit()).toHaveLength(0);
		expect(feedback.frame(view, 16)).toBe(view);
	});

	it('jolts the aim harder for a hit with the shield down (#227), then settles', () => {
		const soft = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		soft.contact(contact);
		const hard = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		hard.contact(contact);
		hard.jolt(3);
		const offset = (v: ChaseView) => Math.hypot(v.target.x, v.target.y - 0, v.target.z);
		// Compared over a few frames: the shake is two sines, any one frame may cross zero.
		let a = 0,
			b = 0;
		for (let i = 0; i < 6; i++) {
			a = Math.max(a, offset(soft.frame(view, 16)));
			b = Math.max(b, offset(hard.frame(view, 16)));
		}
		expect(b).toBeGreaterThan(a);
		for (let i = 0; i < 200; i++) hard.frame(view, 16);
		expect(hard.frame(view, 16)).toBe(view);
	});

	it('draws the proxies only when asked', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		const proxies = () => scene.meshes.filter((m) => m.name.startsWith('Collision proxy'));
		expect(proxies()).toHaveLength(0);
		feedback.showProxies(true);
		expect(proxies().filter((m) => m.isEnabled())).toHaveLength(sdf1Proxies.length);
		feedback.showProxies(false);
		expect(proxies().filter((m) => m.isEnabled())).toHaveLength(0);
	});

	it('compiles the spark shader after the first frame, before the first hit', () => {
		const compile = vi.spyOn(Material.prototype, 'forceCompilationAsync');
		new FreeCamera('eye', Vector3.Zero(), scene);
		createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		expect(compile).not.toHaveBeenCalled();
		scene.render();
		expect(compile).toHaveBeenCalledTimes(1);
		expect(compile.mock.calls[0]![0].name).toMatch(/^Graze spark/);
		scene.render();
		expect(compile).toHaveBeenCalledTimes(1);
	});

	it('an arc (#1055) lights a white core and a ring of blue-white sparks round it, from the pool', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		feedback.arc({ x: 1, y: 8, z: 2 });
		const lit = scene.meshes.filter((m) => m.name.startsWith('Graze spark') && m.isEnabled());
		expect(lit).toHaveLength(ARC.ring + 1);
		const names = lit.map((m) => m.material?.name).sort();
		expect(names.filter((n) => n === 'Arc core')).toHaveLength(1);
		expect(names.filter((n) => n === 'Arc spark')).toHaveLength(ARC.ring);
		// The ring sits round the core, and above it.
		for (const p of arcSparks({ x: 1, y: 8, z: 2 })) {
			expect(Math.hypot(p.x - 1, p.z - 2)).toBeCloseTo(ARC.out, 6);
			expect(p.y).toBeGreaterThan(8);
		}
		// A plain spark after it is the hot orange again, whatever slot it takes.
		feedback.spark({ x: 0, y: 0, z: 0 }, 1);
		const last = scene.meshes.filter((m) => m.name.startsWith('Graze spark'))[ARC.ring + 1]!;
		expect(last.material?.name).toBe('Graze spark');
	});
});
