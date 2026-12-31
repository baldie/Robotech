/**
 * The sky over the Earth town (#2890): a painted late afternoon. The haze's own
 * colour at the horizon, so the far ground runs into it, up through a pale band
 * to a clear blue; a low sun where the shadows say it is; and a few long, thin
 * clouds, hard-edged in two flat tones like the cels. Nothing moves and nothing
 * is downloaded. One box behind the world, no texture.
 *
 * Taste call (colour-lighting): a guess, not yet seen by David (Taste.md).
 */
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { BACKDROP_GROUP, DAY_SKY } from '../groups';
import { noShadow } from '../shadowPolicy';
import { DUST, STORM_RISEN, type V3 } from './stormEdge';

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDirection;
void main() {
	gl_Position = worldViewProjection * vec4(position, 1.0);
	vDirection = position;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vDirection;
uniform vec3 sun;
uniform vec3 horizon;
// The sandstorm (#2899): its dust, and 0-1 how far the eye is into it.
uniform vec4 storm;
// ...and how far it has risen ahead of an eye still short of it (#3445, ./stormEdge).
uniform vec4 stormRise;
${STORM_RISEN}
const vec3 DISC = vec3(1.0, 0.97, 0.86);
#ifdef PAINTED
// The sun goes down (#4264): the colours change in a run.
uniform vec3 pale;
uniform vec3 high;
uniform vec3 glow;
uniform vec3 cloudLit;
uniform vec3 cloudShade;
#define PALE pale
#define HIGH high
#define GLOW glow
#define CLOUD_LIT cloudLit
#define CLOUD_SHADE cloudShade
#else
const vec3 PALE = vec3(0.80, 0.87, 0.86);
const vec3 HIGH = vec3(0.36, 0.60, 0.82);
const vec3 GLOW = vec3(1.0, 0.80, 0.50);
const vec3 CLOUD_LIT = vec3(0.95, 0.89, 0.80);
const vec3 CLOUD_SHADE = vec3(0.78, 0.76, 0.82);
#endif
float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
// Value noise that meets itself every 'round' steps of x: once round the horizon.
float noise(vec2 p, float round) {
	vec2 i = floor(p);
	vec2 f = p - i;
	f = f * f * (3.0 - 2.0 * f);
	float a = mod(i.x, round);
	float b = mod(i.x + 1.0, round);
	return mix(
		mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x),
		mix(hash(vec2(a, i.y + 1.0)), hash(vec2(b, i.y + 1.0)), f.x),
		f.y
	);
}
// x once round the horizon, 0-1; y the height, 0-1.
float cloud(vec2 p) {
	return 0.68 * noise(p * vec2(9.0, 13.0), 9.0) + 0.32 * noise(p * vec2(31.0, 34.0) + vec2(0.0, 5.0), 31.0);
}
void main() {
	vec3 d = normalize(vDirection);
	// Under the horizon only the ground's far edge shows it: the haze, flat.
	float ahead = stormRisen(d.xz / max(length(d.xz), 0.001), stormRise);
	if (d.y <= 0.0) {
		gl_FragColor = vec4(mix(mix(horizon, storm.rgb, ahead), storm.rgb, storm.w), 1.0);
		return;
	}
	vec3 c = mix(horizon, PALE, smoothstep(0.0, 0.2, d.y));
	c = mix(c, HIGH, smoothstep(0.1, 0.62, d.y));
	float toSun = dot(d, sun);
	float near = max(toSun, 0.0);
	c = mix(c, GLOW, 0.65 * pow(near, 14.0));
	// Long, thin clouds in a belt over the horizon.
	vec2 p = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, d.y);
	float there = smoothstep(0.06, 0.16, d.y) * (1.0 - smoothstep(0.34, 0.62, d.y));
	if (there > 0.0) {
		float cut = mix(1.0, 0.64, there);
		float edge = smoothstep(cut, cut + 0.012, cloud(p));
		// Their second tone, along the underside.
		float under = 1.0 - smoothstep(cut, cut + 0.012, cloud(p - vec2(0.0, 0.016)));
		c = mix(c, mix(CLOUD_LIT, CLOUD_SHADE, under), 0.85 * edge);
	}
	// The sun: a flat disc and one flat ring round it.
	c = mix(c, DISC, 0.45 * smoothstep(0.9971, 0.9973, toSun));
	c = mix(c, DISC, smoothstep(0.9988, 0.99895, toSun));
	// The dust rising over the edge: thickest at the ground, no top to it, only less and less.
	if (ahead > 0.0) {
		float tall = (0.04 + 0.62 * ahead) * (0.55 + 0.9 * noise(vec2(p.x * 13.0, 3.0 + 2.0 * d.y), 13.0));
		float thin = 1.0 - smoothstep(0.0, tall, d.y);
		c = mix(c, storm.rgb, ahead * thin * thin);
	}
	// In the storm the dust closes over it, the horizon first.
	c = mix(c, storm.rgb, smoothstep(0.7 * d.y, 0.7 * d.y + 0.34, storm.w * 1.04));
	// The dither keeps the gradient from banding on 8-bit displays.
	float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
	gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
}`;

/** The sky's own colours (#4264): over the haze, overhead, round the sun, and the clouds' two tones. */
export interface SkyPaint {
	readonly pale: V3;
	readonly high: V3;
	readonly glow: V3;
	readonly cloudLit: V3;
	readonly cloudShade: V3;
}

const PAINTS = ['pale', 'high', 'glow', 'cloudLit', 'cloudShade'] as const;

/** Paints a sky made with a `paint`. */
export function paintSky(material: ShaderMaterial, paint: SkyPaint): void {
	for (const name of PAINTS) material.setVector3(name, new Vector3(...paint[name]));
}

/** `sun` is the unit vector toward it, `horizon` the haze's colour there; `paint` for colours that can change, the late afternoon's own without. */
export function createDaySky(scene: Scene, sun: V3, horizon: V3, paint?: SkyPaint): Mesh {
	const material = new ShaderMaterial(
		'day sky',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position'],
			uniforms: [
				'worldViewProjection',
				'sun',
				'horizon',
				'storm',
				'stormRise',
				...(paint ? PAINTS : [])
			],
			defines: paint ? ['#define PAINTED'] : []
		}
	);
	if (paint) paintSky(material, paint);
	material.setVector3('sun', new Vector3(...sun));
	material.setVector3('horizon', new Vector3(...horizon));
	material.setVector4('storm', new Vector4(...DUST.thick, 0));
	material.setVector4('stormRise', new Vector4(0, 0, 0, 0));
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	const box = CreateBox(DAY_SKY, { size: 10000 }, scene);
	box.material = material;
	box.infiniteDistance = true;
	box.alwaysSelectAsActiveMesh = true;
	box.renderingGroupId = BACKDROP_GROUP;
	box.isPickable = false;
	noShadow([box], 'sky');
	return box;
}
