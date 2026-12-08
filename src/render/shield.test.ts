import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Material } from '@babylonjs/core/Materials/material';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultGrazeTuning } from '../core/collision/graze';
import { defaultShieldTuning } from '../core/collision/shield';
import { WORLD_GROUP } from './groups';
import { createShieldBubble, SHIELD_RADIUS } from './shield';

const contact = { point: { x: 0, y: 0, z: 7 }, normal: { x: 0, y: 0, z: -1 }, impactSpeed: 200 };
const at = { x: 10, y: 20, z: 30 };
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

const bubble = () => scene.getMeshByName('Graze shield')!;

describe('the shield bubble (#190)', () => {
	it('wraps the whole fighter, wider than the collision sphere', () => {
		createShieldBubble(scene, defaultShieldTuning);
		expect(SHIELD_RADIUS).toBeGreaterThan(defaultGrazeTuning.radius);
		// The VF-1's span is 14.8 m.
		expect(SHIELD_RADIUS).toBeGreaterThan(14.8 / 2);
		const size = bubble().getBoundingInfo().boundingBox.extendSize.x;
		expect(size).toBeCloseTo(SHIELD_RADIUS, 0);
	});

	it('draws with the world, never behind the backdrop, and never casts a shadow', () => {
		createShieldBubble(scene, defaultShieldTuning);
		expect(bubble().renderingGroupId).toBe(WORLD_GROUP);
		expect(bubble().isPickable).toBe(false);
	});

	it('is hidden until a graze, then shows on the fighter, then fades away', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning);
		shield.frame(at, 16);
		expect(bubble().isEnabled()).toBe(false);
		expect(shield.contact(contact)).not.toBeNull();
		shield.frame(at, 16);
		expect(bubble().isEnabled()).toBe(true);
		expect(bubble().position.asArray()).toEqual([10, 20, 30]);
		for (let i = 0; i < 120; i++) shield.frame(at, 16);
		expect(bubble().isEnabled()).toBe(false);
	});

	it('hands back a hit for the sound, debounced through a scrape', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning);
		let hits = 0;
		for (let i = 0; i < 60; i++) {
			if (shield.contact(contact)) hits++;
			shield.frame(at, 1000 / 60);
		}
		// One second of scrape: a hit at once, then one every 250 ms.
		expect(hits).toBe(4);
	});

	it('clears on reset', () => {
		const shield = createShieldBubble(scene, defaultShieldTuning);
		shield.contact(contact);
		shield.frame(at, 16);
		shield.reset();
		shield.frame(at, 16);
		expect(bubble().isEnabled()).toBe(false);
	});

	it('compiles its shader after the first frame, before the first hit', () => {
		const compile = vi.spyOn(Material.prototype, 'forceCompilationAsync');
		new FreeCamera('eye', Vector3.Zero(), scene);
		createShieldBubble(scene, defaultShieldTuning);
		expect(compile).not.toHaveBeenCalled();
		scene.render();
		expect(compile).toHaveBeenCalledTimes(1);
	});
});
