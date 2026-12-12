// TVs left on (#1059, Options > Experimental): the lit screens of the TVs in
// the building the pilot is in (core/city/tvs). One small canvas card drawn
// once in code (billboardView drawBroadcast), one material, one mesh of a
// quad per screen on the floors drawn: a slow pulse, scanlines and a bright
// band rolling down it in the shader. When the building's power dies (its
// offices wrecked, #531) the picture rolls, turns to static and goes dark.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import { TV_DEATH, TV_DEATH_TOTAL, tvScreens } from '../../core/city/tvs';
import { coplanar } from '../coplanar';
import { BROADCAST_SIZE, drawBroadcast } from './billboardView';
import { Geo } from './geometry';
import { toMesh } from './index';
import { SIMPLE_VERTEX } from './shader';
import { onSignFonts } from './signText';

const f = (n: number) => n.toFixed(3);

const TV_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec3 vColor;
uniform sampler2D art;
uniform float t;
uniform float since;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
	vec2 uv = vUV;
	vec3 c;
	if (since < 0.0) {
		// On: the card, breathing a little, with scanlines and a soft band rolling down.
		c = texture2D(art, uv).rgb;
		float pulse = 0.9 + 0.1 * sin(t * 2.2);
		float lines = 0.92 + 0.08 * sin(uv.y * 480.0);
		float y = fract(uv.y + t * 0.12);
		float band = smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.06, 0.14, y));
		c = c * pulse * lines + band * 0.07;
	} else if (since < ${f(TV_DEATH.roll)}) {
		// The power going: the picture rolls and tears.
		float k = since / ${f(TV_DEATH.roll)};
		vec2 r = vec2(uv.x + 0.05 * k * sin(uv.y * 40.0 + since * 70.0), fract(uv.y + k * k * 2.5));
		c = texture2D(art, r).rgb * (1.0 - 0.4 * k);
		if (fract(r.y * 0.5 + 0.2) < 0.08) c *= 0.1;
	} else if (since < ${f(TV_DEATH_TOTAL)}) {
		// Static, fading.
		float n = hash(floor(vec2(uv.x * 96.0, uv.y * 60.0)) + floor(t * 30.0));
		float fade = 1.0 - (since - ${f(TV_DEATH.roll)}) / ${f(TV_DEATH.static)};
		c = vec3(n) * (0.3 + 0.55 * fade);
	} else {
		// Dark glass.
		c = vec3(0.02, 0.025, 0.03);
	}
	gl_FragColor = vec4(c * vColor, 1.0);
}`;

/** Seconds since a death long past: the shader's "dark". */
const LONG_DEAD = 1e4;

export interface TvView {
	/** The TVs among these placements are the ones lit now. */
	show(placements: readonly Placement[]): void;
	/** The building's power died now (`now` false: long ago, dark from the start). */
	kill(now: boolean): void;
	/** A new run: the building whole again, the TVs back on. */
	revive(): void;
	dispose(): void;
}

export function createTvView(scene: Scene): TvView | null {
	// No canvas (node, the tests): nothing to draw the card on.
	const canvas = typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';
	if (!canvas) return null;
	const texture = new DynamicTexture('TV broadcast', { ...BROADCAST_SIZE }, scene, true);
	const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
	const draw = () => {
		drawBroadcast(ctx);
		texture.update(true);
	};
	draw();
	onSignFonts(draw);
	const material = new ShaderMaterial(
		'TV broadcast',
		scene,
		{ vertexSource: SIMPLE_VERTEX, fragmentSource: TV_FRAGMENT },
		{
			attributes: ['position', 'uv', 'color'],
			uniforms: ['world', 'viewProjection', 't', 'since'],
			samplers: ['art']
		}
	);
	material.setTexture('art', texture);
	material.setFloat('since', -1);
	coplanar(material, 'tvScreen');
	let mesh: Mesh | null = null;
	let shown = '';
	let diedAt: number | null = null;
	const t0 = performance.now();
	const observer = scene.onBeforeRenderObservable.add(() => {
		if (!mesh) return;
		const now = performance.now();
		material.setFloat('t', (now - t0) / 1000);
		material.setFloat(
			'since',
			diedAt === null ? -1 : Math.min(LONG_DEAD, Math.max(0, (now - diedAt) / 1000))
		);
	});
	return {
		show(placements) {
			const screens = tvScreens(placements);
			const key = screens.map((s) => `${f(s.x)},${f(s.y)},${f(s.z)}`).join(';');
			if (key === shown) return;
			shown = key;
			mesh?.dispose();
			mesh = null;
			if (!screens.length) return;
			const g = new Geo();
			const style = { color: [1, 1, 1] as const, pattern: 0 as const };
			for (const s of screens) {
				g.place = { x: s.x, y: s.y - s.height / 2, z: s.z, yaw: s.yaw, size: 1 };
				const w = s.width / 2,
					h = s.height;
				// Facing +z; u0 at local +x, the viewer's left, as the billboard's.
				g.quad([w, 0, 0], [-w, 0, 0], [-w, h, 0], [w, h, 0], style, [
					[0, 0],
					[1, 0],
					[1, 1],
					[0, 1]
				]);
			}
			mesh = toMesh(g, 'TV screens', scene);
			mesh.material = material;
		},
		kill(now) {
			if (diedAt !== null) return;
			diedAt = now ? performance.now() : performance.now() - LONG_DEAD * 1000;
		},
		revive() {
			diedAt = null;
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(observer);
			mesh?.dispose();
			material.dispose();
			texture.dispose();
		}
	};
}
