/**
 * Bloom (#196): bright highlights (exhaust, explosion cores, beams, sun glints,
 * lit windows) bleed a soft glow. `?bloom=a|b|off` picks the look (looks.ts).
 *
 * Babylon's BloomEffect in a pipeline of its own: the same four passes the
 * DefaultRenderingPipeline would run (extract highlights, blur X, blur Y,
 * merge), without the rest of that pipeline's code in the bundle, and without
 * its image-processing pass. Tone mapping stays in the materials
 * (lighting/index.ts), so the frame read here is already graded and the
 * threshold is a luma of the displayed frame (looks.ts).
 *
 * It attaches at the end of the camera's chain, after the heat shimmer
 * (exhaust/shimmer.ts), as that file asks. The HUD and menus are DOM over the
 * canvas, so nothing here can reach them.
 */
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { BloomEffect } from '@babylonjs/core/PostProcesses/bloomEffect';
import type { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { PostProcessRenderPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipeline';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import type { Scene } from '@babylonjs/core/scene';
import { bloomKernel, bloomScale, bloomThreshold, type BloomLook } from './looks';

export interface Bloom {
	readonly look: BloomLook;
	/** The current effect: a resize across 1440p replaces it (looks.ts bloomScale). */
	readonly effect: BloomEffect;
	/** The bloom's passes on the camera, in order. */
	readonly passes: readonly PostProcess[];
}

const PIPELINE = 'bloom';

/**
 * The base pipeline's dispose() is empty. Babylon's manager disposes a pipeline
 * whose shaders turn out unsupported, and without this its passes would stay
 * on the camera, drawing nothing useful every frame.
 */
class BloomPipeline extends PostProcessRenderPipeline {
	disposed = false;

	constructor(
		engine: AbstractEngine,
		readonly effect: BloomEffect
	) {
		super(engine, PIPELINE);
		this.addEffect(effect);
	}

	override dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		const cameras = [...this._cameras];
		this._detachCameras(cameras);
		for (const camera of cameras) this.effect.disposeEffects(camera);
	}
}

/** Lives as long as the scene; null (and nothing attached) when `look` is null. */
export function createBloom(scene: Scene, camera: Camera, look: BloomLook | null): Bloom | null {
	if (!look) return null;
	const engine = scene.getEngine();
	const manager = scene.postProcessRenderPipelineManager;

	const build = (height: number): { pipeline: BloomPipeline; passes: PostProcess[] } => {
		const scale = bloomScale(look, height);
		const effect = new BloomEffect(scene, scale, look.weight, bloomKernel(look, height, scale));
		effect.threshold = bloomThreshold(look);
		const pipeline = new BloomPipeline(engine, effect);
		manager.addPipeline(pipeline);
		manager.attachCamerasToRenderPipeline(PIPELINE, camera);
		const passes = effect.getPostProcesses(camera) ?? [];
		// Any post-process moves the scene off the canvas and loses its MSAA. When
		// bloom is the first pass (no shimmer: `?shimmer=0`, `?burner=off`), it is
		// the one the scene draws into, so it asks for the samples back. WebGL1
		// has no multisampled render targets.
		const first = camera._postProcesses.find((p) => !!p);
		if (first && first === passes[0] && engine.version > 1) {
			first.samples = Math.min(4, engine.getCaps().maxMSAASamples || 1);
		}
		return { pipeline, passes };
	};

	let current = build(engine.getRenderHeight());

	const resized = engine.onResizeObservable.add(() => {
		if (current.pipeline.disposed) {
			engine.onResizeObservable.remove(resized);
			return;
		}
		const height = engine.getRenderHeight();
		const scale = bloomScale(look, height);
		if (scale !== current.pipeline.effect.bloomScale) {
			// The blur targets' size is fixed at construction: rebuild. It lands at
			// the end of the chain, where the old one was, after the shimmer.
			manager.removePipeline(PIPELINE);
			current.pipeline.dispose();
			current = build(height);
			return;
		}
		// Babylon re-derives the blur whenever the kernel it is given changes;
		// bloomKernel only changes when the compiled kernel does.
		const kernel = bloomKernel(look, height, scale);
		if (kernel !== current.pipeline.effect.kernel) current.pipeline.effect.kernel = kernel;
	});
	scene.onDisposeObservable.addOnce(() => engine.onResizeObservable.remove(resized));

	return {
		look,
		get effect() {
			return current.pipeline.effect;
		},
		get passes() {
			return current.passes;
		}
	};
}
