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
import { BloomEffect } from '@babylonjs/core/PostProcesses/bloomEffect';
import type { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import { PostProcessRenderPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipeline';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import type { Scene } from '@babylonjs/core/scene';
import { bloomKernel, bloomThreshold, type BloomLook } from './looks';

export interface Bloom {
	readonly look: BloomLook;
	readonly effect: BloomEffect;
	/** The bloom's passes on the camera, in order. */
	readonly passes: readonly PostProcess[];
}

const PIPELINE = 'bloom';

/** Lives as long as the scene; null (and nothing attached) when `look` is null. */
export function createBloom(scene: Scene, camera: Camera, look: BloomLook | null): Bloom | null {
	if (!look) return null;
	const engine = scene.getEngine();
	const effect = new BloomEffect(
		scene,
		look.scale,
		look.weight,
		bloomKernel(look, engine.getRenderHeight())
	);
	effect.threshold = bloomThreshold(look);
	const pipeline = new PostProcessRenderPipeline(engine, PIPELINE);
	pipeline.addEffect(effect);
	const manager = scene.postProcessRenderPipelineManager;
	manager.addPipeline(pipeline);
	manager.attachCamerasToRenderPipeline(PIPELINE, camera);

	const passes = effect.getPostProcesses(camera) ?? [];
	// Any post-process moves the scene off the canvas and loses its MSAA. When
	// bloom is the first pass (no shimmer: `?shimmer=0`, `?burner=off`), it is
	// the one the scene draws into, so it asks for the samples back.
	const first = camera._postProcesses.find((p) => !!p);
	if (first && first === passes[0] && engine.version > 1) {
		first.samples = Math.min(4, engine.getCaps().maxMSAASamples || 1);
	}

	engine.onResizeObservable.add(() => {
		effect.kernel = bloomKernel(look, engine.getRenderHeight());
	});
	return { look, effect, passes };
}
