import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChaseView } from '../core/camera/chase';
import { defaultGrazeTuning } from '../core/collision/graze';
import { sdf1Proxies } from '../core/collision/sdf1';
import { createGrazeFeedback } from './graze';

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

afterEach(() => engine.dispose());

function lit() {
	return scene.meshes.filter((m) => m.name.startsWith('Graze spark') && m.isEnabled());
}

describe('graze feedback', () => {
	it('shows nothing and leaves the camera alone until something is hit', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		expect(feedback.frame(view, 16)).toBe(view);
		expect(lit()).toHaveLength(0);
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

	it('draws the proxies only when asked', () => {
		const feedback = createGrazeFeedback(scene, sdf1Proxies, defaultGrazeTuning);
		const proxies = () => scene.meshes.filter((m) => m.name.startsWith('Collision proxy'));
		expect(proxies()).toHaveLength(0);
		feedback.showProxies(true);
		expect(proxies().filter((m) => m.isEnabled())).toHaveLength(sdf1Proxies.length);
		feedback.showProxies(false);
		expect(proxies().filter((m) => m.isEnabled())).toHaveLength(0);
	});
});
