import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EVENT_MS } from '../core/barrier/barrier';
import { barrierFor, createBarrierView } from './barrier';
import { WORLD_GROUP } from './groups';

let engine: NullEngine;
beforeEach(() => {
	engine = new NullEngine();
});
afterEach(() => engine.dispose());

function scene() {
	const s = new Scene(engine);
	new FreeCamera('eye', new Vector3(0, 0, -3000), s);
	return s;
}

describe('the barrier view (#265)', () => {
	it('creates nothing with the toggle off, or in the city', () => {
		const s = scene();
		const before = [
			s.meshes.length,
			s.materials.length,
			s.onBeforeRenderObservable.observers.length
		];
		expect(barrierFor(s, '', false)).toBeNull();
		expect(barrierFor(s, '?barrier=off', false)).toBeNull();
		expect(barrierFor(s, '?barrier=on', true)).toBeNull();
		expect([
			s.meshes.length,
			s.materials.length,
			s.onBeforeRenderObservable.observers.length
		]).toEqual(before);
		expect(barrierFor(s, '?barrier=on', false)).not.toBeNull();
		expect(s.meshes.length).toBe(before[0]! + 2);
	});

	it('draws one disc and its bolts during an event, none when not allowed, and renders', () => {
		const s = scene();
		const view = createBarrierView(s);
		const [disc, bolts] = view.meshes;
		expect([disc!.renderingGroupId, bolts!.renderingGroupId]).toEqual([WORLD_GROUP, WORLD_GROUP]);
		expect(disc!.isEnabled()).toBe(false);
		expect(view.frame(16, false)).toBeNull();
		const seen = { disc: 0, bolts: 0, max: 0 };
		for (let t = 0; t < EVENT_MS; t += 16) {
			view.frame(16, true);
			if (disc!.isEnabled()) seen.disc++;
			if (bolts!.isEnabled()) seen.bolts++;
		}
		expect(seen.disc).toBeGreaterThan(60);
		expect(seen.bolts).toBeGreaterThan(10);
		expect(() => s.render()).not.toThrow();
		// Cut at first contact: hidden at once.
		view.frame(16, false);
		expect(disc!.isEnabled()).toBe(false);
		expect(bolts!.isEnabled()).toBe(false);
	});
});
