/**
 * Full-screen pink hallucination post-process for the Flowers of Life (#3713):
 * one lightweight fragment pass, detached from the camera whenever intensity is
 * zero so it costs nothing outside the spell.
 *
 * Layered progression driven by core's 172 s sim clock (`hallucinationUniforms`):
 *  1. Pink undulating ripples along the screen edges
 *  2. Magenta afterimage ghost trails
 *  3. Drifting pink/magenta flower petal patterns around the periphery
 *  4. Slow breathing landscape distortion (disabled under reduced motion)
 *
 * Keeps the central sightline readable so a route out stays clear, respects
 * `prefers-reduced-motion`, and uses only slow continuous waves (no rapid flashes).
 */
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Effect } from '@babylonjs/core/Materials/effect';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import type { Scene } from '@babylonjs/core/scene';
import {
	hallucinationUniforms,
	type HallucinationUniforms
} from '../../core/earth/hallucinationLook';

const NAME = 'flowerHallucination';

const UNIFORMS = [
	'uIntensity',
	'uRipples',
	'uAfterimage',
	'uPetals',
	'uBreathe',
	'uTime',
	'uMotion',
	'uAspect',
	'uLowPower'
];

Effect.ShadersStore[NAME + 'FragmentShader'] = /* glsl */ `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float uIntensity;
uniform float uRipples;
uniform float uAfterimage;
uniform float uPetals;
uniform float uBreathe;
uniform float uTime;
uniform float uMotion;
uniform float uAspect;
uniform float uLowPower;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

mat2 rot2(float a) {
	float c = cos(a), s = sin(a);
	return mat2(c, -s, s, c);
}

// Crisp translucent flower petal silhouette inside a tiled cell.
vec2 petalLayer(vec2 p, float scale, float driftSpeed, float seed) {
	vec2 q = p * scale;
	q.y += uTime * driftSpeed * uMotion;
	q.x += sin(q.y * 0.55 + uTime * 0.35 * uMotion + seed) * 0.36;
	vec2 cell = floor(q);
	vec2 f = fract(q) - 0.5;
	float h1 = hash21(cell + seed);
	float h2 = hash21(cell + seed + 17.3);
	// Sparse enough that petals frame the view rather than cluttering it.
	if (h1 < 0.44) return vec2(0.0);
	vec2 jitter = (vec2(h1, h2) - 0.5) * 0.40;
	float angle = h2 * 6.28318 + uTime * (0.28 + 0.22 * h1) * uMotion;
	vec2 lp = rot2(angle) * (f - jitter);
	// Pointed teardrop flower petal shape with a crisp outline.
	float size = 0.13 + 0.08 * h2;
	float taper = mix(1.85, 1.15, smoothstep(-size, size, lp.y));
	vec2 sp = vec2(lp.x * taper, lp.y);
	float d = length(sp);
	float fill = smoothstep(size, size * 0.72, d) * (0.62 + 0.38 * h1);
	float core = smoothstep(size * 0.78, size * 0.28, d);
	return vec2(fill, core);
}

void main() {
	vec2 centered = (vUV - 0.5) * vec2(uAspect, 1.0);
	// Aspect-normalized elliptical distance: 0 at center, 1.0 at all four edges, 1.41 at corners.
	vec2 norm = (vUV - 0.5) * 2.0;
	float er = length(norm);
	float r = length(centered);
	// Keep the central corridor readable so the route out stays legible.
	float edge = smoothstep(0.46, 1.18, er);
	float outer = smoothstep(0.60, 1.08, er);

	// Layer 4: Slow breathing landscape distortion (0 under reduced motion).
	vec2 uv = vUV;
	if (uBreathe > 0.001) {
		float breathAmp = mix(0.20, 1.0, edge) * uBreathe;
		vec2 radial = norm * (sin(uTime * 0.95 - er * 2.8) * 0.014 * breathAmp);
		vec2 swell = vec2(
			sin(vUV.y * 6.5 + uTime * 1.05),
			cos(vUV.x * 5.5 - uTime * 0.85)
		) * (0.009 * breathAmp);
		uv = clamp(vUV + radial + swell, 0.002, 0.998);
	}

	vec4 base = texture2D(textureSampler, uv);
	vec3 col = base.rgb;

	// Layer 2: Magenta afterimages (soft offset echoes tinted orchid-magenta).
	if (uAfterimage > 0.001) {
		float driftA = uMotion > 0.5 ? uTime * 0.68 : 0.7;
		float driftB = uMotion > 0.5 ? uTime * 0.52 : 1.1;
		vec2 off = vec2(cos(driftA), sin(driftB)) * (0.010 + 0.020 * edge) * uAfterimage;
		vec3 echoA = texture2D(textureSampler, clamp(uv + off, 0.002, 0.998)).rgb;
		vec3 echoB = texture2D(textureSampler, clamp(uv - off * 1.4, 0.002, 0.998)).rgb;
		vec3 ghost = (echoA * 0.6 + echoB * 0.4) * vec3(1.24, 0.28, 0.88);
		float ghostMix = mix(0.09, 0.42, edge) * uAfterimage;
		col = mix(col, max(col, ghost), ghostMix);
	}

	// Subtle rose-pink atmosphere that deepens smoothly without washing out the center.
	vec3 roseTint = vec3(0.98, 0.40, 0.74);
	float wash = mix(0.04, 0.24, edge) * uIntensity;
	col = mix(col, col * vec3(1.06, 0.72, 0.92) + roseTint * 0.24, wash);

	// Layer 1: Pink ripples framing all four edges of the screen.
	if (uRipples > 0.001) {
		float ang = atan(norm.y, norm.x);
		float wobble =
			sin(ang * 5.0 + uTime * 0.62 * uMotion) * 0.055 +
			cos(ang * 3.0 - uTime * 0.44 * uMotion) * 0.040;
		float ringA = sin((er + wobble) * 16.0 - uTime * 1.55 * uMotion) * 0.5 + 0.5;
		float ringB = sin((er - wobble) * 10.0 + uTime * 1.05 * uMotion) * 0.5 + 0.5;
		float rippleWave = mix(ringA, ringB, 0.45);
		float crest = smoothstep(0.32, 0.88, rippleWave);
		float rippleMask = outer * (0.34 + 0.66 * crest) * uRipples;
		vec3 rippleCol = mix(vec3(0.86, 0.14, 0.56), vec3(1.0, 0.56, 0.82), crest);
		col = mix(col, rippleCol, clamp(rippleMask * 0.66, 0.0, 0.70));
	}

	// Layer 3: Drifting flower petal patterns framing the outer view.
	if (uPetals > 0.001) {
		float petalMask = smoothstep(0.42, 0.92, er) * uPetals;
		vec2 p1 = petalLayer(centered, 4.4, 0.22, 1.3);
		vec2 p2 = uLowPower > 0.5 ? vec2(0.0) : petalLayer(rot2(0.45) * centered, 6.8, 0.30, 9.7) * 0.75;
		float fill = clamp(p1.x + p2.x, 0.0, 1.0) * petalMask;
		float core = clamp(p1.y + p2.y, 0.0, 1.0);
		vec3 petalCol = mix(vec3(0.90, 0.18, 0.62), vec3(1.0, 0.78, 0.91), core);
		col = mix(col, petalCol, fill * 0.66);
	}

	// Keep r referenced cleanly in case a driver warns on unused locals.
	col += vec3(r * 0.0);
	gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
}`;

export interface HallucinationPass {
	/** Updates the hallucination pass; detaches when intensity is 0 so it costs nothing. */
	frame(intensity: number, clockMs: number, reducedMotion: boolean): void;
	/** Whether the pass is currently attached to the camera. */
	readonly active: boolean;
}

/**
 * Creates the hallucination post-process after `cityFilm` and `bloom`.
 * Re-attaches itself last on resize so it always runs over the final graded frame.
 */
export function createHallucinationPass(
	scene: Scene,
	camera: Camera,
	lowPower = false
): HallucinationPass {
	const engine = scene.getEngine();
	const pass = new PostProcess(
		'flower hallucination',
		NAME,
		UNIFORMS,
		null,
		1,
		null,
		undefined,
		engine
	);
	let shown = false;
	let current: HallucinationUniforms = hallucinationUniforms(0, 0, false);

	pass.onApply = (effect) => {
		const w = Math.max(1, engine.getRenderWidth());
		const h = Math.max(1, engine.getRenderHeight());
		effect.setFloat('uIntensity', current.intensity);
		effect.setFloat('uRipples', current.ripples);
		effect.setFloat('uAfterimage', current.afterimage);
		effect.setFloat('uPetals', current.petals);
		effect.setFloat('uBreathe', current.breathe);
		effect.setFloat('uTime', current.timeSec);
		effect.setFloat('uMotion', current.motion);
		effect.setFloat('uAspect', w / h);
		effect.setFloat('uLowPower', lowPower ? 1 : 0);
	};

	const place = () => {
		camera.detachPostProcess(pass);
		pass.samples = 1;
		camera.attachPostProcess(pass);
		const first = camera._postProcesses.find((p) => !!p);
		if (first === pass && engine.version > 1)
			pass.samples = Math.min(4, engine.getCaps().maxMSAASamples || 1);
	};

	const resized = engine.onResizeObservable.add(() => {
		if (shown) place();
	});
	scene.onDisposeObservable.addOnce(() => engine.onResizeObservable.remove(resized));

	return {
		frame(intensity, clockMs, reducedMotion) {
			current = hallucinationUniforms(intensity, clockMs, reducedMotion);
			if (current.active === shown) return;
			shown = current.active;
			if (shown) place();
			else camera.detachPostProcess(pass);
		},
		get active() {
			return shown;
		}
	};
}
