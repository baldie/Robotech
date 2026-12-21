// City shading, SSAO (#2303, option B on card #2298): Babylon's SSAO2 at half
// resolution on the city's camera, a PC look only (ambient.ts pickCityAo
// falls back to off on touch). Built once with the city and kept as long as
// the scene, like the shadow rig. Off by default: with the toggle off nothing
// here is imported into a frame.
//
// Cost, kept small on purpose: the geometry buffer (depth and normals) is
// drawn at half size, the occlusion pass at half size with 8 samples, the
// cheap blur, and no occlusion past 120 m, where the haze takes over anyway.
import type { Camera } from '@babylonjs/core/Cameras/camera';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import '@babylonjs/core/Rendering/geometryBufferRendererSceneComponent';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { craftMeshes } from '../casters';

/** Half resolution: the geometry buffer, the occlusion pass and the first blur. */
export const SSAO_RATIO = 0.5;

/** The game's own shaders whose meshes are drawn where their vertices say: the city, its insides, the hangars. */
const SOLID_SHADERS =
	/^(City|U\.N\. Spacy hangar|Interior \d+|Depots|Supplies|Evacuation things|Far doors)$/;

/** Whether a mesh belongs in the geometry buffer: lit models (foes, kits) and the solid city shaders. */
export function solid(mesh: AbstractMesh): boolean {
	const material = mesh.material;
	if (!material) return false;
	const kind = material.getClassName();
	if (kind === 'PBRMaterial' || kind === 'StandardMaterial') return true;
	return kind === 'ShaderMaterial' && SOLID_SHADERS.test(material.name);
}

export interface CitySsao {
	readonly pipeline: SSAO2RenderingPipeline;
	dispose(): void;
}

/** SSAO on the scene's camera, or null where WebGL 2 is missing (SSAO2 needs it). */
export function createCitySsao(scene: Scene, camera: Camera | null): CitySsao | null {
	if (!camera || !SSAO2RenderingPipeline.IsSupported) return null;
	// The geometry buffer at half size, made before the pipeline so it takes this one.
	const buffer = scene.enableGeometryBufferRenderer(SSAO_RATIO);
	if (!buffer) return null;
	// Only what the camera drew last frame and whose shape is its geometry: the
	// buffer draws every mesh with its own shader, so a billboard the game turns
	// in its vertex shader (the evacuation's smoke, the loot beams, the battle
	// outside) would land in it raw, as dark slabs across the street.
	const drawn: AbstractMesh[] = [];
	buffer.renderList = drawn;
	// The player's own machine is left out too: the chase eye sits a few metres
	// from it, and its depth there smeared dark slabs over the street (#2303).
	let mine = new Set<AbstractMesh>();
	let version = -1;
	const before = scene.onBeforeRenderObservable.add(() => {
		const craft = craftMeshes(scene);
		if (craft && craft.version !== version) {
			version = craft.version;
			mine = new Set(craft.meshes);
		}
		const active = scene.getActiveMeshes();
		drawn.length = 0;
		for (let i = 0; i < active.length; i++) {
			const mesh = active.data[i]!;
			if (!mine.has(mesh) && solid(mesh)) drawn.push(mesh);
		}
	});
	const pipeline = new SSAO2RenderingPipeline(
		'City SSAO',
		scene,
		{ ssaoRatio: SSAO_RATIO, blurRatio: 1 },
		[camera],
		true
	);
	// SSAO2 draws its occlusion pass at full size whatever the ratio says
	// (ssao2RenderingPipeline.pure.js _createSSAOPostProcess(1.0)); a pass's
	// size is its `_options`, read on every activate, so halve it here.
	const ssao = (pipeline as unknown as { _ssaoPostProcess?: { _options: unknown } })
		._ssaoPostProcess;
	if (ssao && typeof ssao._options === 'number') ssao._options = SSAO_RATIO;
	pipeline.samples = 8;
	pipeline.radius = 2.5;
	pipeline.totalStrength = 1.1;
	pipeline.base = 0.1;
	pipeline.maxZ = 120;
	pipeline.expensiveBlur = false;
	return {
		pipeline,
		dispose() {
			scene.onBeforeRenderObservable.remove(before);
			pipeline.dispose();
			scene.disableGeometryBufferRenderer();
		}
	};
}
