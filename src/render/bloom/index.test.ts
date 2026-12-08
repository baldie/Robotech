import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBloom } from './index';
import { BLOOMS, bloomKernel, bloomThreshold } from './looks';

let engine: NullEngine;
let scene: Scene;
let camera: FreeCamera;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	engine = new NullEngine({
		renderWidth: 1280,
		renderHeight: 720,
		textureSize: 512,
		deterministicLockstep: false,
		lockstepMaxSteps: 1
	});
	scene = new Scene(engine);
	camera = new FreeCamera('eye', new Vector3(0, 0, -10), scene);
	scene.imageProcessingConfiguration.toneMappingEnabled = true;
});

afterEach(() => {
	engine.dispose();
	vi.runAllTimers();
	vi.useRealTimers();
});

const chain = () => camera._postProcesses.filter((p): p is PostProcess => !!p);

describe('createBloom', () => {
	it('adds nothing for no look, so ?bloom=off is the frame from before', () => {
		expect(createBloom(scene, camera, null)).toBeNull();
		expect(chain()).toHaveLength(0);
	});

	it('runs after a post-process already on the camera, such as the heat shimmer', () => {
		const shimmer = new PostProcess('shimmer', 'pass', null, null, 1, null, undefined, engine);
		camera.attachPostProcess(shimmer, 0);
		const bloom = createBloom(scene, camera, BLOOMS.a)!;
		const passes = chain();
		expect(passes[0]).toBe(shimmer);
		expect(passes.slice(1)).toEqual(bloom.passes);
		expect(bloom.passes.length).toBeGreaterThan(1);
	});

	it('leaves tone mapping in the materials, not in a post-process', () => {
		createBloom(scene, camera, BLOOMS.b);
		vi.runAllTimers();
		const processing = scene.imageProcessingConfiguration;
		expect(processing.isEnabled).toBe(true);
		expect(processing.toneMappingEnabled).toBe(true);
		expect(processing.applyByPostProcess).toBe(false);
	});

	it('sets the threshold and weight from the look', () => {
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		expect(bloom.effect.threshold).toBeCloseTo(bloomThreshold(BLOOMS.b));
		expect(bloom.effect.weight).toBeCloseTo(BLOOMS.b.weight);
	});

	it('sizes the blur to the render height, and again on resize', () => {
		const bloom = createBloom(scene, camera, BLOOMS.a)!;
		expect(bloom.effect.kernel).toBeCloseTo(bloomKernel(BLOOMS.a, 720));
		// NullEngine reports its construction size whatever setSize says.
		vi.spyOn(engine, 'getRenderHeight').mockReturnValue(400);
		engine.onResizeObservable.notifyObservers(engine);
		expect(bloom.effect.kernel).toBeCloseTo(bloomKernel(BLOOMS.a, 400));
	});
});
