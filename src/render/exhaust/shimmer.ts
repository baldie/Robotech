/**
 * Heat shimmer behind the nozzles (#78): one full-screen post-process that
 * wobbles the picture inside a capsule per plume. The mask is analytic (see
 * src/core/exhaust/shimmer.ts), so there is no mask render pass.
 *
 * How it composes with image processing or tone mapping added later:
 *  - Today, and with the lighting pass in #86, tone mapping runs inside the
 *    materials (scene.imageProcessingConfiguration), so the frame this pass
 *    reads is already graded. Distorting it only moves pixels; it changes no
 *    colour, so the order does not matter.
 *  - If tone mapping moves into a post-process (an ImageProcessingPostProcess
 *    or a DefaultRenderingPipeline), the shimmer must run first, on the scene
 *    colour, so the grade applies once to the distorted picture. `attach`
 *    inserts at index 0 of the camera's chain for that reason; a pipeline
 *    attached afterwards appends behind it. Bloom (#196, bloom/index.ts) does.
 *
 * Attaching any post-process moves the scene into an offscreen target, which
 * loses the canvas's MSAA. The pass asks for 4 samples on WebGL2 to keep edges
 * as they were. Off on low-power devices (shimmerAllowed): that target and the
 * full-screen pass are the cost the issue asked to keep off them.
 */
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Effect } from '@babylonjs/core/Materials/effect';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import type { Scene } from '@babylonjs/core/scene';
import {
	MAX_SHIMMER_SEGMENTS,
	packShimmer,
	type PackedShimmer,
	type ProjectedPlume
} from '../../core/exhaust/shimmer';
import type { CraftBurner } from './index';

const NAME = 'heatShimmer';

Effect.ShadersStore[NAME + 'FragmentShader'] = /* glsl */ `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec4 segments[${MAX_SHIMMER_SEGMENTS}];
uniform vec2 shape[${MAX_SHIMMER_SEGMENTS}];
uniform float count;
uniform float time;
uniform float aspect;
void main() {
	vec2 p = vec2(vUV.x * aspect, vUV.y);
	float mask = 0.0;
	for (int i = 0; i < ${MAX_SHIMMER_SEGMENTS}; i++) {
		if (float(i) >= count) break;
		vec2 a = segments[i].xy * vec2(aspect, 1.0);
		vec2 b = segments[i].zw * vec2(aspect, 1.0);
		vec2 ab = b - a;
		float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-8), 0.0, 1.0);
		float d = length(p - (a + ab * t));
		// The hot column widens downstream and dies out at the plume's end.
		float r = shape[i].x * (0.7 + 0.9 * t);
		float m = (1.0 - smoothstep(0.0, r, d)) * smoothstep(0.0, 0.12, t) * (1.0 - 0.75 * t);
		mask = max(mask, m * shape[i].y);
	}
	vec2 uv = vUV;
	if (mask > 0.002) {
		// Two crossed travelling ripples: cheap, and reads as rising heat.
		vec2 q = p * vec2(70.0, 55.0);
		vec2 wobble = vec2(
			sin(q.y * 0.9 + time * 21.0) + 0.6 * sin(q.x * 1.3 - time * 15.0 + q.y * 0.4),
			cos(q.x * 0.8 + time * 17.0) + 0.6 * sin(q.y * 1.1 + time * 27.0)
		);
		uv += wobble * mask * 0.0016;
	}
	gl_FragColor = texture2D(textureSampler, uv);
}`;

/**
 * Lives as long as the camera: nothing in the game turns it off once on.
 *
 * With no plume to wobble the pass is a plain copy of the frame, so it stands
 * aside (#795): taken off the camera, with its samples handed to the pass
 * behind it (bloom's first), which then takes the scene as it took the copy,
 * the same pixels. Back on the frame a plume is projected again. Only when a
 * pass stands behind it: alone, it keeps the scene off the canvas.
 */
export function createShimmer(scene: Scene, camera: Camera, burners: readonly CraftBurner[]): void {
	const engine = scene.getEngine();
	const postProcess = new PostProcess(
		'heat shimmer',
		NAME,
		['segments', 'shape', 'count', 'time', 'aspect'],
		null,
		1,
		null,
		undefined,
		engine
	);
	camera.attachPostProcess(postProcess, 0);
	if (engine.version > 1) postProcess.samples = Math.min(4, engine.getCaps().maxMSAASamples || 1);
	let packed: PackedShimmer | undefined;
	const plumes: ProjectedPlume[] = [];
	let time = 0;
	const pack = () => {
		plumes.length = 0;
		for (const burner of burners) burner.project(scene, plumes);
		packed = packShimmer(plumes, packed);
		return packed;
	};
	let attached = true;
	/** The pass given the shimmer's samples while it stands aside. */
	let handed: PostProcess | null = null;
	const takeBack = () => {
		if (handed && camera._postProcesses.includes(handed)) handed.samples = 1;
		handed = null;
	};
	scene.onBeforeRenderObservable.add(() => {
		// Every frame, drawn or not, so the ripples run on as they always did.
		time = (time + Math.min(engine.getDeltaTime(), 100) / 1000) % 600;
		const next = camera._postProcesses.find((p) => !!p && p !== postProcess) ?? null;
		if (!next) {
			if (!attached) {
				camera.attachPostProcess(postProcess, 0);
				attached = true;
			}
			handed = null;
			return;
		}
		// This frame's view, as the pass would project with it.
		scene.setTransformMatrix(camera.getViewMatrix(), camera.getProjectionMatrix());
		const plume = pack().count > 0;
		if (plume && !attached) {
			takeBack();
			camera.attachPostProcess(postProcess, 0);
			attached = true;
		} else if (!plume && attached) {
			camera.detachPostProcess(postProcess);
			attached = false;
		}
		if (!attached && next !== handed) {
			takeBack();
			handed = next;
			next.samples = postProcess.samples;
		}
	});
	postProcess.onApply = (effect) => {
		const packed = pack();
		effect.setFloatArray4('segments', packed.segments);
		effect.setFloatArray2('shape', packed.shape);
		effect.setFloat('count', packed.count);
		effect.setFloat('time', time);
		effect.setFloat('aspect', engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
	};
}
