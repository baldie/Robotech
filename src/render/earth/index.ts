// Earth in the backdrop (#153): one mesh on the camera-relative shell, between
// the battle and the stars. The planet is not modelled. A cap of that shell,
// covering just the disc and its glow, traces each pixel's view ray against a
// unit sphere (looks.ts traceEarth), so the limb is exact at any angular size
// and every number in the shader is near 1. One draw call, three textures.
// The day map may be a window of the globe and the clouds a band of it
// (files.ts, `?earthres=`); the shader maps into either.
//
// Draw order inside BACKDROP_GROUP:
//   - the backdrop box and the battle's hulls are opaque, so they draw first;
//     the hulls write depth.
//   - the stars draw next, the first of the transparents (SKY_ALPHA_INDEX).
//   - Earth right after them, over them: inside the disc it is fully opaque,
//     so no star shows through, and past the limb the glow fades over them.
//   - the battle's missile smoke (#197) next (alphaIndex 0, battle/effects.ts),
//     alpha-blended, so the fire lands over it.
//   - the battle's fire, flashes, debris and missile heads last (default alphaIndex), and nearer.
// Its shell lies past every hull's farthest point (battle/index.ts fitShell
// keeps those inside STAR_RADIUS - STAR_MARGIN) and inside the star shell, so
// the depth test keeps the hulls in front of it, along any ray.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Scene } from '@babylonjs/core/scene';
import { STAR_MARGIN } from '../battle';
import { tangents } from '../battle/plan';
import { BACKDROP_GROUP } from '../groups';
import { SUN_DIRECTION } from '../lighting/looks';
import { SKY_ALPHA_INDEX, STAR_RADIUS } from '../sky';
import { redRows } from './clouds';
import { earthFiles, pickEarthRes, type EarthRes } from './files';
import {
	ATMOSPHERE,
	capAngle,
	CLOUD_EDGES,
	earthCentre,
	earthDistance,
	earthFrame,
	frameUniform,
	HAZE,
	POLE_EPSILON,
	type EarthLook
} from './looks';

/** Halfway between the deepest hull and the stars. */
export const EARTH_SHELL = STAR_RADIUS - STAR_MARGIN / 2;
/** Rings and segments of the cap. At 64 x 96 its chords sag under a metre from the shell. */
const RINGS = 64,
	SEGMENTS = 96;
/** The clouds drift once round the globe in this many seconds. Taste call. */
const CLOUD_LAP_SECONDS = 3600;

const vertex = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDirection;
void main() {
	gl_Position = worldViewProjection * vec4(position, 1.0);
	vDirection = position;
}`;

// Colour work is in linear light, out to sRGB at the end, then premultiplied:
// the backdrop's other shaders write sRGB straight, outside image processing.
export const EARTH_FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D dayMap;
uniform sampler2D cloudMap;
uniform sampler2D lightMap;
uniform mat3 frame;
uniform vec3 centre;
uniform float range;
uniform vec3 sun;
uniform float cloudShift;
// Where the day map sits on the globe (u0, v0, du, dv), and the clouds in latitude (v0, dv).
uniform vec4 dayRect;
uniform vec2 cloudBand;
varying vec3 vDirection;

const float PI = 3.14159265;
const float ATMOSPHERE = ${ATMOSPHERE.toFixed(4)};
const vec3 SKY = vec3(0.32, 0.58, 1.0);
const float POLE_EPSILON = ${POLE_EPSILON.toExponential(1)};
const float HAZE_FLOOR = ${HAZE.floor.toFixed(3)};
const float HAZE_LIMB = ${HAZE.limb.toFixed(3)};
const float HAZE_POWER = ${HAZE.power.toFixed(1)};
const float CLOUD_LOW = ${CLOUD_EDGES[0].toFixed(3)};
const float CLOUD_HIGH = ${CLOUD_EDGES[1].toFixed(3)};

// Longitude wraps at the map's edge. Mip selection takes the derivative of u,
// which jumps by 1 across the wrap and would draw a seam of the smallest mip:
// a second u that wraps on the far side of the globe is used wherever it is
// the smoother of the two.
vec2 pickU(float u, float v) {
	float a = fract(u);
	float b = fract(u + 0.5) - 0.5;
	return vec2(fwidth(a) <= fwidth(b) + 1e-6 ? a : b, v);
}

void main() {
	vec3 ray = normalize(vDirection);
	vec3 c = centre * range;
	float b = dot(ray, c);
	// The ray's nearest approach to the centre, in Earth radii.
	float q = sqrt(max(range * range - b * b, 0.0));
	float px = max(fwidth(q), 1e-5);
	float cover = 1.0 - smoothstep(1.0 - px, 1.0 + px, q);

	// Past the limb the nearest point on the globe stands in: the edge pixels
	// blend toward the surface they almost hit.
	float t = b - sqrt(max(1.0 - q * q, 0.0));
	vec3 n = normalize(ray * t - c);
	vec3 toEye = -ray;
	float mu = dot(n, sun);

	vec3 g = frame * n;
	// atan(0, 0) is undefined in GLSL: at a pole, nudge x off zero (looks.ts globeUv).
	float gx = abs(g.x) + abs(g.z) < POLE_EPSILON ? POLE_EPSILON : g.x;
	float u = atan(g.z, gx) / (2.0 * PI) + 0.5;
	float v = asin(clamp(g.y, -1.0, 1.0)) / PI + 0.5;
	vec2 uv = pickU(u, v);
	// A window never crosses the date line (files.ts mapWindow), so inside it
	// u runs straight, with no wrap to pick round.
	vec2 dayUv = dayRect.z < 1.0 ? (vec2(u, v) - dayRect.xy) / dayRect.zw : uv;
	vec2 cuv = pickU(u + cloudShift, v);
	cuv.y = (cuv.y - cloudBand.x) / cloudBand.y;

	vec3 ground = pow(texture2D(dayMap, dayUv).rgb, vec3(2.2));
	// Alpha from the cloud map's brightness, eased so faint veils clear off the
	// sea and the cores stay solid; laid over the ground below.
	float cloud = smoothstep(CLOUD_LOW, CLOUD_HIGH, texture2D(cloudMap, cuv).r);
	vec2 night = texture2D(lightMap, uv).rg;

	float lit = clamp(mu, 0.0, 1.0);
	// The sun's glint off open water, under clear sky.
	vec3 halfway = normalize(sun + toEye);
	float glint = night.g * (1.0 - cloud) * pow(max(dot(n, halfway), 0.0), 80.0) * 0.5;
	vec3 surface = ground * lit + vec3(1.0, 0.94, 0.82) * glint * lit;
	surface = mix(surface, vec3(0.95) * lit, cloud);
	// The night side is not quite black: a trace of the day map, as if by
	// moonlight, so the dark limb still reads as a planet against the stars.
	surface += mix(ground, vec3(0.6), cloud) * 0.025 * (1.0 - lit);
	// City lights, warm, on the night side and dimmed under cloud.
	float dark = 1.0 - smoothstep(-0.12, 0.05, mu);
	surface += vec3(1.0, 0.68, 0.34) * night.r * night.r * dark * (1.0 - 0.8 * cloud) * 0.8;
	// Atmosphere: blue haze thickening toward the limb, on the day side and a
	// little past the terminator.
	float graze = 1.0 - clamp(dot(n, toEye), 0.0, 1.0);
	float dusk = smoothstep(-0.2, 0.25, mu);
	surface = mix(surface, SKY * dusk, clamp(HAZE_FLOOR + pow(graze, HAZE_POWER) * HAZE_LIMB, 0.0, 1.0) * dusk);

	// The glow beyond the limb, lit where the limb is.
	float halo = exp(-max(q - 1.0, 0.0) / (ATMOSPHERE * 0.45)) * smoothstep(-0.25, 0.2, mu);
	halo *= step(1.0, q + px);

	vec3 colour = mix(SKY * 0.9, surface, cover);
	float alpha = cover + (1.0 - cover) * halo * 0.85;
	if (alpha < 0.002) discard;
	gl_FragColor = vec4(pow(colour, vec3(1.0 / 2.2)) * alpha, alpha);
}`;

/** The cap of the shell around `centre` out to `angle` degrees: a fan of rings. */
function buildCap(scene: Scene, centre: readonly [number, number, number], angle: number): Mesh {
	const [right, up] = tangents(centre);
	const positions: number[] = [],
		indices: number[] = [];
	const maxAngle = (angle * Math.PI) / 180;
	for (let ring = 0; ring <= RINGS; ring++) {
		const theta = (maxAngle * ring) / RINGS;
		for (let s = 0; s < SEGMENTS; s++) {
			const phi = (2 * Math.PI * s) / SEGMENTS;
			const across = Math.sin(theta);
			for (let k = 0; k < 3; k++) {
				const d =
					centre[k]! * Math.cos(theta) +
					(right[k]! * Math.cos(phi) + up[k]! * Math.sin(phi)) * across;
				positions.push(d * EARTH_SHELL);
			}
		}
	}
	for (let ring = 0; ring < RINGS; ring++) {
		for (let s = 0; s < SEGMENTS; s++) {
			const a = ring * SEGMENTS + s,
				b = ring * SEGMENTS + ((s + 1) % SEGMENTS);
			indices.push(a, a + SEGMENTS, b, b, a + SEGMENTS, b + SEGMENTS);
		}
	}
	const mesh = new Mesh('earth', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, false, 3);
	// (RINGS + 1) * SEGMENTS = 6,240 vertices: 16-bit indices, like the sky.
	mesh.setIndices(Uint16Array.from(indices));
	return mesh;
}

/** Fetches an image and uploads its red channel alone, as an R8 texture with mips. */
async function oneChannel(url: string, scene: Scene): Promise<RawTexture> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`earth: ${url}: ${response.status}`);
	const bitmap = await createImageBitmap(await response.blob(), {
		premultiplyAlpha: 'none',
		colorSpaceConversion: 'none'
	});
	const { width, height } = bitmap;
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('earth: no 2D context to decode the clouds');
	context.drawImage(bitmap, 0, 0);
	bitmap.close();
	const red = redRows(context.getImageData(0, 0, width, height).data, width, height);
	return new RawTexture(
		red,
		width,
		height,
		Constants.TEXTUREFORMAT_R,
		scene,
		true,
		false,
		Texture.TRILINEAR_SAMPLINGMODE,
		Constants.TEXTURETYPE_UNSIGNED_BYTE
	);
}

export interface Earth {
	readonly mesh: Mesh;
	/** Settles once its maps are in, loaded or failed. Nothing in the game waits on it; the visual capture does (settle.ts). */
	readonly ready: Promise<void>;
}

/** Builds the planet for a look (`pickEarth`); `?earth=off` builds nothing. */
export function createEarth(
	scene: Scene,
	look: EarthLook | null,
	{ lowPower = false, res = pickEarthRes('') }: { lowPower?: boolean; res?: EarthRes } = {}
): Earth | null {
	if (!look) return null;
	const centre = earthCentre(look);
	const mesh = buildCap(scene, centre, capAngle(look));
	const engine = scene.getEngine();
	const files = earthFiles(lowPower, res, look, engine.getCaps().maxTextureSize);
	const loads: Promise<void>[] = [];
	// Longitude wraps round the globe, but a window of it stops at its edges, or
	// the coarse mips would blend its east edge into its west. Latitude stops.
	const sample = (map: BaseTexture, window: boolean) => {
		map.wrapU = window ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
		map.wrapV = Texture.CLAMP_ADDRESSMODE;
		map.anisotropicFilteringLevel = 8;
		return map;
	};
	const texture = (url: string, window = false) => {
		let settle!: () => void;
		loads.push(new Promise<void>((resolve) => (settle = resolve)));
		const map = new Texture(
			url,
			scene,
			false,
			true,
			Texture.TRILINEAR_SAMPLINGMODE,
			() => settle(),
			() => settle()
		);
		return sample(map, window);
	};
	const material = new ShaderMaterial(
		'earth',
		scene,
		{ vertexSource: vertex, fragmentSource: EARTH_FRAGMENT },
		{
			attributes: ['position'],
			uniforms: [
				'worldViewProjection',
				'frame',
				'centre',
				'range',
				'sun',
				'cloudShift',
				'dayRect',
				'cloudBand'
			],
			samplers: ['dayMap', 'cloudMap', 'lightMap'],
			needAlphaBlending: true
		}
	);
	material.setTexture('dayMap', texture(files.day, files.dayRect[2] < 1));
	// The cloud map is one channel. On WebGL2 it goes up as R8, a quarter of the
	// memory of the RGBA a decoded image takes (#175 review); WebGL1 has no R8,
	// and a raw upload there would skip Babylon's resize of a non-square map.
	if (engine.version >= 2) {
		// Clear sky until the clouds are in, so the sampler is never unbound.
		const clear = new RawTexture(new Uint8Array(1), 1, 1, Constants.TEXTUREFORMAT_R, scene, false);
		material.setTexture('cloudMap', clear);
		loads.push(
			oneChannel(files.clouds, scene).then(
				(map) => {
					material.setTexture('cloudMap', sample(map, false));
					clear.dispose();
				},
				() => {
					// Fall back to the ordinary upload, and wait for it.
					material.setTexture('cloudMap', texture(files.clouds));
					clear.dispose();
					return loads[loads.length - 1];
				}
			)
		);
	} else {
		material.setTexture('cloudMap', texture(files.clouds));
	}
	material.setTexture('lightMap', texture(files.lights));
	material.setMatrix3x3('frame', frameUniform(earthFrame(look)));
	material.setVector3('centre', new Vector3(...centre));
	material.setFloat('range', earthDistance(look));
	material.setVector3('sun', new Vector3(...SUN_DIRECTION));
	material.setFloat('cloudShift', 0);
	material.setVector4('dayRect', new Vector4(...files.dayRect));
	material.setVector2('cloudBand', new Vector2(...files.cloudBand));
	material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	mesh.material = material;
	mesh.infiniteDistance = true;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = BACKDROP_GROUP;
	mesh.alphaIndex = SKY_ALPHA_INDEX + 1;
	mesh.isPickable = false;

	// Seconds of engine time, so a stalled tab resumes where it left off.
	let seconds = 0;
	scene.onBeforeRenderObservable.add(() => {
		seconds = (seconds + scene.getEngine().getDeltaTime() / 1000) % CLOUD_LAP_SECONDS;
		material.setFloat('cloudShift', seconds / CLOUD_LAP_SECONDS);
	});
	return { mesh, ready: Promise.all(loads).then(() => undefined) };
}
