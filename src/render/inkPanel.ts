/**
 * The MIA screen's inked sepia panel (#460, David's verdict B): the frozen
 * frame drains to a comic book's last panel. One full-screen pass: the
 * picture's light in a few sepia tones on paper, its edges inked black, its
 * shadows in halftone dots. The border, the stamp and the caption are DOM
 * (ui/hud/mia.ts).
 *
 * It costs nothing alive: the pass is made the first time it is needed,
 * attached at the end of the camera's chain while `amount` is above zero,
 * and detached again on the retry. Whatever camera is active then gets it.
 */
import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Effect } from '@babylonjs/core/Materials/effect';
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess';
import type { Scene } from '@babylonjs/core/scene';

const NAME = 'inkPanel';

Effect.ShadersStore[NAME + 'FragmentShader'] = /* glsl */ `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 texel;
uniform float amount;
uniform float dotPx;
float luma(vec2 uv) {
	return dot(texture2D(textureSampler, uv).rgb, vec3(0.299, 0.587, 0.114));
}
void main() {
	vec3 colour = texture2D(textureSampler, vUV).rgb;
	float l = dot(colour, vec3(0.299, 0.587, 0.114));
	// Sobel on the light, a little wide so the line reads on a phone.
	vec2 o = texel * 1.5;
	float tl = luma(vUV + vec2(-o.x, o.y)), t = luma(vUV + vec2(0.0, o.y)), tr = luma(vUV + o);
	float ml = luma(vUV - vec2(o.x, 0.0)), mr = luma(vUV + vec2(o.x, 0.0));
	float bl = luma(vUV - o), b = luma(vUV - vec2(0.0, o.y)), br = luma(vUV + vec2(o.x, -o.y));
	float gx = tr + 2.0 * mr + br - tl - 2.0 * ml - bl;
	float gy = tl + 2.0 * t + tr - bl - 2.0 * b - br;
	float edge = smoothstep(0.16, 0.42, length(vec2(gx, gy)));
	// Three flat tones, softly stepped, on warm paper.
	float lifted = clamp((l - 0.06) * 1.35, 0.0, 1.0);
	float q = floor(lifted * 3.0 + 0.5) / 3.0;
	float tone = mix(lifted, q, 0.7);
	vec3 paper = vec3(0.95, 0.87, 0.69);
	vec3 sepia = vec3(0.46, 0.31, 0.16);
	vec3 ink = vec3(0.09, 0.06, 0.04);
	vec3 panel = mix(sepia, paper, tone);
	// Halftone in the shadows: a dot grid at 45 degrees, dots grow as it darkens.
	vec2 p = gl_FragCoord.xy / dotPx;
	p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p;
	float d = length(fract(p) - 0.5);
	float r = 0.62 * sqrt(clamp(1.0 - tone, 0.0, 1.0)) * smoothstep(0.85, 0.35, tone);
	float dotMask = 1.0 - smoothstep(r - 0.06, r + 0.06, d);
	panel = mix(panel, sepia * 0.55, dotMask * 0.75);
	panel = mix(panel, ink, edge * 0.9);
	// The colour drains first, the ink comes in behind it.
	vec3 drained = mix(colour, vec3(l) * vec3(1.08, 0.94, 0.74), smoothstep(0.0, 0.5, amount));
	gl_FragColor = vec4(mix(drained, panel, smoothstep(0.25, 1.0, amount)), 1.0);
}`;

export interface InkPanel {
	/** 0 is the scene as it is (and no pass at all), 1 the finished panel. */
	set(amount: number): void;
}

export function createInkPanel(scene: Scene): InkPanel {
	const engine = scene.getEngine();
	let pass: PostProcess | null = null;
	let on: Camera | null = null;
	let amount = 0;
	const make = () => {
		const made = new PostProcess(
			'ink panel',
			NAME,
			['texel', 'amount', 'dotPx'],
			null,
			1,
			null,
			undefined,
			engine
		);
		made.onApply = (effect) => {
			const w = Math.max(1, engine.getRenderWidth());
			const h = Math.max(1, engine.getRenderHeight());
			effect.setFloat2('texel', 1 / w, 1 / h);
			effect.setFloat('amount', amount);
			// About 90 dots across the short side, whatever the screen.
			effect.setFloat('dotPx', Math.max(3, Math.min(w, h) / 90));
		};
		return made;
	};
	return {
		set(next) {
			amount = Math.max(0, Math.min(1, next));
			const camera = amount > 0 ? scene.activeCamera : null;
			if (camera === on) return;
			if (on && pass) on.detachPostProcess(pass);
			on = camera;
			if (camera) {
				pass ??= make();
				camera.attachPostProcess(pass);
			}
		}
	};
}
