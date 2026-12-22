/**
 * The city's film curve (#2441, cityAir.ts): one full-screen pass, one texture
 * read. It goes after the bloom, so the bloom still reads the frame its
 * threshold was tuned on (#1248: signs and doors stay under it) and its glow
 * takes the curve with the rest. The craft and foes are ACES graded in their
 * materials already and take this on top, as everything in the frame does.
 */
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Effect } from '@babylonjs/core/Materials/effect';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import type { Scene } from '@babylonjs/core/scene';
import { FILM_EXPOSURE, FILM_WHITE } from './cityAir';

const NAME = 'cityFilm';

Effect.ShadersStore[NAME + 'FragmentShader'] = /* glsl */ `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
void main() {
	vec4 frame = texture2D(textureSampler, vUV);
	vec3 x = pow(clamp(frame.rgb, 0.0, 1.0), vec3(2.2)) * ${FILM_EXPOSURE.toFixed(4)};
	vec3 y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14) * ${FILM_WHITE.toFixed(6)};
	gl_FragColor = vec4(pow(clamp(y, 0.0, 1.0), vec3(1.0 / 2.2)), frame.a);
}`;

export interface FilmPass {
	/** On while the city is what is drawn; off, the pass is off the camera and costs nothing. */
	show(on: boolean): void;
}

/** Make it after the bloom: it re-takes its place behind it when a resize rebuilds that. */
export function createFilmPass(scene: Scene, camera: Camera): FilmPass {
	const engine = scene.getEngine();
	const pass = new PostProcess('city film', NAME, null, null, 1, null, undefined, engine);
	let shown = false;
	const place = () => {
		camera.detachPostProcess(pass);
		pass.samples = 1;
		camera.attachPostProcess(pass);
		// First in the chain (no shimmer, no bloom), the scene draws into it: it
		// asks for the canvas's samples back, as the bloom does.
		const first = camera._postProcesses.find((p) => !!p);
		if (first === pass && engine.version > 1)
			pass.samples = Math.min(4, engine.getCaps().maxMSAASamples || 1);
	};
	const resized = engine.onResizeObservable.add(() => {
		if (shown) place();
	});
	scene.onDisposeObservable.addOnce(() => engine.onResizeObservable.remove(resized));
	return {
		show(on) {
			if (on === shown) return;
			shown = on;
			if (on) place();
			else camera.detachPostProcess(pass);
		}
	};
}
