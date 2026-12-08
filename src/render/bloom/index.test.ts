import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBloom } from './index';
import { BLOOMS, bloomKernel, bloomScale, bloomThreshold } from './looks';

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

/** NullEngine reports its construction size whatever setSize says. */
const resize = (height: number) => {
	vi.spyOn(engine, 'getRenderHeight').mockReturnValue(height);
	engine.onResizeObservable.notifyObservers(engine);
};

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

	it('sets the threshold and weight from the look', () => {
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		expect(bloom.effect.threshold).toBeCloseTo(bloomThreshold(BLOOMS.b));
		expect(bloom.effect.weight).toBeCloseTo(BLOOMS.b.weight);
	});

	it('sizes the blur to the render height, and again on resize', () => {
		const bloom = createBloom(scene, camera, BLOOMS.a)!;
		expect(bloom.effect.kernel).toBeCloseTo(bloomKernel(BLOOMS.a, 720));
		resize(400);
		expect(bloom.effect.kernel).toBeCloseTo(bloomKernel(BLOOMS.a, 400));
	});

	it('does not rebuild the blur on a resize that compiles the same kernel (#206)', () => {
		const bloom = createBloom(scene, camera, BLOOMS.a)!;
		const kernel = bloom.effect.kernel;
		const compile = vi.spyOn(engine, 'createEffect');
		// 720 → 730: round(0.05 × h) goes 36 → 37, which Babylon compiles to the same 17.
		resize(730);
		expect(bloom.effect.kernel).toBe(kernel);
		expect(compile).not.toHaveBeenCalled();
	});

	it('halves the blur scale above 1440p, and rebuilds behind the shimmer when a resize crosses it (#206)', () => {
		const shimmer = new PostProcess('shimmer', 'pass', null, null, 1, null, undefined, engine);
		camera.attachPostProcess(shimmer, 0);
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		const small = bloom.passes;
		expect(bloom.effect.bloomScale).toBe(BLOOMS.b.scale);

		resize(2160);
		expect(bloom.effect.bloomScale).toBe(bloomScale(BLOOMS.b, 2160));
		expect(bloom.effect.bloomScale).toBe(BLOOMS.b.scale / 2);
		expect(bloom.effect.kernel).toBeCloseTo(bloomKernel(BLOOMS.b, 2160));
		expect(chain()).toEqual([shimmer, ...bloom.passes]);
		for (const pass of small) expect(chain()).not.toContain(pass);

		resize(1080);
		expect(bloom.effect.bloomScale).toBe(BLOOMS.b.scale);
		expect(chain()).toEqual([shimmer, ...bloom.passes]);
	});

	it('starts at the halved scale on a 4K canvas', () => {
		vi.spyOn(engine, 'getRenderHeight').mockReturnValue(2160);
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		expect(bloom.effect.bloomScale).toBe(BLOOMS.b.scale / 2);
	});

	it('takes its passes off the camera when a shader is unsupported and Babylon drops the pipeline (#206)', () => {
		const shimmer = new PostProcess('shimmer', 'pass', null, null, 1, null, undefined, engine);
		camera.attachPostProcess(shimmer, 0);
		const bloom = createBloom(scene, camera, BLOOMS.a)!;
		vi.spyOn(bloom.passes[1]!, 'isSupported', 'get').mockReturnValue(false);
		scene.postProcessRenderPipelineManager.update();
		expect(chain()).toEqual([shimmer]);
		// A later resize must not bring it back.
		resize(1080);
		expect(chain()).toEqual([shimmer]);
	});
});

describe('MSAA on the first pass', () => {
	const webgl = (version: number, maxMSAASamples: number) => {
		vi.spyOn(engine, 'version', 'get').mockReturnValue(version);
		const caps = engine.getCaps();
		vi.spyOn(engine, 'getCaps').mockReturnValue({ ...caps, maxMSAASamples });
	};

	it('asks for the samples back when bloom is the pass the scene draws into (WebGL2)', () => {
		webgl(2, 8);
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		expect(bloom.passes[0]!.samples).toBe(4);
	});

	it('asks for no more samples than the device has', () => {
		webgl(2, 2);
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		expect(bloom.passes[0]!.samples).toBe(2);
	});

	it('leaves samples alone on WebGL1, which has no multisampled targets', () => {
		webgl(1, 4);
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		expect(bloom.passes[0]!.samples).toBe(1);
	});

	it('leaves them to the shimmer when the shimmer is first', () => {
		webgl(2, 8);
		const shimmer = new PostProcess('shimmer', 'pass', null, null, 1, null, undefined, engine);
		camera.attachPostProcess(shimmer, 0);
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		expect(bloom.passes[0]!.samples).toBe(1);
	});

	it('asks again after a resize rebuilds the passes', () => {
		webgl(2, 8);
		const bloom = createBloom(scene, camera, BLOOMS.b)!;
		resize(2160);
		expect(bloom.passes[0]!.samples).toBe(4);
		expect(chain()[0]).toBe(bloom.passes[0]);
	});
});
