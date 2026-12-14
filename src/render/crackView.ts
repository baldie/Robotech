// Hop cracks (#804), drawn from core/guardian/hopCracks' pool: each mark a
// quad lying on the street or roof round a Battloid's foot, its look made in
// the fragment shader (no texture). Inked like the rest of the city's damage
// (the bullet holes #483, the broken glass #382): a crushed, darker dent
// under the foot ringed by an ink line, and jagged ink cracks running out
// from it in a starburst, each forking once, with a broken ring of cracks
// part way out. The lines run out from the foot as it lands, then hold.
//
// One mesh, one draw call: thin instances, each a mark's CRACK_STRIDE floats
// (the matrix slot, read here as world0..world3). Lifted off its face and
// pulled forward by render/coplanar; tests depth, writes none.
// Premultiplied alpha. Drawn after the scorch and the holes (alphaIndex).
//
// Unlit, like the scorch and the holes: ink is ink in sun and shade. Hazed
// like the city, by fading out.
//
// Its triangles: two a mark, CRACK_CAP at most (64; 32 on low power), drawn
// only while a mark shows. Counted in the effects' slice of the city's line
// (core/city/fxBudget, #519): render/city/crackKit claims the 'hopCracks' share.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
	CRACK_STRIDE,
	SPREAD_SECONDS,
	writeCracks,
	type CrackPool
} from '../core/guardian/hopCracks';
import { coplanar } from './coplanar';
import { glslSteadySeed, steadySeed } from './steadySeed';
import { WORLD_GROUP } from './groups';

type RGB = readonly [number, number, number];

export interface CrackLook {
	/** The cracks' ink. */
	readonly ink: RGB;
	/** The crushed dent under the foot, and how strongly it shows (0..1). */
	readonly dent: RGB;
	readonly dentAlpha: number;
	/** The city's haze: near (m), far (m), and how much at far. */
	readonly hazeRange: RGB;
}

/**
 * Near-black ink lines, a dusty grey dent. Taste call (materials, David's):
 * a guess, not yet seen by David (#804).
 */
export const CRACK_LOOK: Omit<CrackLook, 'hazeRange'> = {
	ink: [0.07, 0.065, 0.07],
	dent: [0.3, 0.29, 0.28],
	dentAlpha: 0.45
};

/** Metres the quad stands off its face: over the holes', so a crack across a hole shows on it. */
const LIFT = 0.06;
/** Main cracks a mark. */
const RAYS = 9;
/** Breaks along a crack, a mark's radius; and how far (in radii) each break throws it sideways. */
const KINKS = 7;
const JAG = 0.06;

const f = (x: number) => x.toFixed(3);
/** Where a mark's seed sits in its CRACK_STRIDE floats (core/guardian/hopCracks writeCracks: world1.w). */
const SEED_SLOT = 7;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 world0;
attribute vec4 world1;
attribute vec4 world2;
attribute vec4 world3;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 hazeRange;
varying vec2 vCorner;
varying vec4 vMark;
void main(void) {
	vec3 centre = world0.xyz;
	float size = world0.w;
	vec3 n = world1.xyz;
	float seed = world1.w;
	vec3 t0 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
	vec3 b0 = cross(n, t0);
	float turn = seed * 6.2832;
	vec3 t = t0 * cos(turn) + b0 * sin(turn);
	vec3 b = cross(n, t);
	vec3 p = centre + n * ${f(LIFT)} + (t * position.x + b * position.y) * size;
	float h = smoothstep(hazeRange.x, hazeRange.y, length(p - eye)) * hazeRange.z;
	vCorner = position.xy;
	// seed, birth, ring fade, haze
	vMark = vec4(seed, world2.x, world2.y, h);
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform float time;
uniform vec3 ink;
uniform vec3 dent;
uniform float dentAlpha;
varying vec2 vCorner;
varying vec4 vMark;
const float TAU = 6.2832;
vec4 over(vec4 under, vec3 c, float a) {
	return vec4(c * a + under.rgb * (1.0 - a), a + under.a * (1.0 - a));
}
float hash(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
// The angle from a to b, wrapped to -pi..pi.
float wrapped(float d) { return mod(d + 3.1416, TAU) - 3.1416; }
// A crack's kinks: straight runs between breaks, -0.5..0.5, a new break every 1/KINKS.
float kink(float r, float k) {
	float x = r * ${f(KINKS)} + hash(k);
	float i = floor(x);
	return mix(hash(i + k * 13.0), hash(i + 1.0 + k * 13.0), x - i) - 0.5;
}
// An ink line of half-width w at distance d from its middle, px the size of a
// screen pixel across it: smoothed over a pixel, never drawn thinner than
// about one (a thinner line goes fainter rather than breaking up).
float inked(float d, float w, float px) {
	float e = max(w, 0.6 * px);
	return clamp(w / e, 0.35, 1.0) * (1.0 - smoothstep(e - 0.5 * px, e + 0.5 * px, d));
}
// Ink of a jagged crack from radius r0 out to len, leaving the centre at angle th
// and bending off it by bend radians a unit past r0 (a fork); width w at its root.
float crack(float r, float a, float th, float r0, float len, float bend, float w, float k, float px) {
	if (r > len || r < r0) return 0.0;
	// Across the line, signed, then kinked.
	float across = wrapped(a - th - bend * (r - r0)) * r - ${f(JAG)} * kink(r, k);
	return inked(abs(across), mix(w, w * 0.4, r / len), px);
}
void main(void) {
	// Before any discard: the quad's derivatives.
	vec2 dx = dFdx(vCorner), dy = dFdy(vCorner);
	// Back on its whole step before any hash (render/steadySeed, #1107): the
	// interpolated seed is off by a different hair at every pixel, and the
	// hashes below turned that hair into a different crack at every pixel.
	float seed = ${glslSteadySeed('vMark.x')};
	float age = time - vMark.y, ring = vMark.z, h = vMark.w;
	if (age < 0.0) discard;
	float fade = ring * (1.0 - h);
	if (fade <= 0.0) discard;
	// core/guardian/hopCracks crackReveal: the lines run out from the foot.
	float t = min(1.0, age / ${f(SPREAD_SECONDS)});
	float reveal = 1.0 - (1.0 - t) * (1.0 - t);
	float r = length(vCorner);
	if (r >= 1.0) discard;
	float a = atan(vCorner.y, vCorner.x);
	float s = seed * 97.0;
	// A screen pixel's size round the foot (across a crack) and out from it (across a ring).
	vec2 around = vec2(-sin(a), cos(a)), outward = vec2(cos(a), sin(a));
	float pxRound = length(vec2(dot(dx, around), dot(dy, around)));
	float pxOut = length(vec2(dot(dx, outward), dot(dy, outward)));
	float lines = 0.0;
	for (int i = 0; i < ${RAYS}; i++) {
		float fi = float(i);
		float th = (fi + 0.5 * hash(s + fi)) * TAU / ${f(RAYS)};
		float len = (0.55 + 0.42 * hash(s + fi * 3.1)) * reveal;
		lines = max(lines, crack(r, a, th, 0.0, len, 0.0, 0.035, s + fi, pxRound));
		// One fork a crack, part way out, bending off to one side.
		float r0 = (0.3 + 0.25 * hash(s + fi * 5.7)) * len;
		float side = hash(s + fi * 1.3) > 0.5 ? 1.0 : -1.0;
		float flen = len * (0.65 + 0.3 * hash(s + fi * 4.3));
		lines = max(lines, crack(r, a, th, r0, flen, side * (0.8 + 0.6 * hash(s + fi * 2.9)), 0.022, s + fi + 0.5, pxRound));
	}
	// A broken ring of cracks part way out, in arcs.
	float rr = 0.42 + 0.04 * sin(a * 5.0 + s);
	float arcs = step(0.45, fract(a * 3.0 / TAU * 2.0 + hash(s + 40.0)));
	lines = max(lines, arcs * step(rr, reveal) * inked(abs(r - rr), 0.014, pxOut));
	// The dent under the foot, ragged, ringed in ink.
	float edge = 0.24 + 0.03 * sin(a * 7.0 + s) + 0.02 * sin(a * 13.0 - s);
	vec4 o = vec4(0.0);
	o = over(o, dent, dentAlpha * (1.0 - smoothstep(edge - 0.03, edge, r)) * smoothstep(0.0, 0.3, reveal));
	lines = max(lines, inked(abs(r - edge), 0.02, pxOut) * smoothstep(0.0, 0.2, reveal));
	o = over(o, ink, lines);
	gl_FragColor = o * fade;
}`;

export interface CrackView {
	readonly mesh: Mesh;
	readonly material: ShaderMaterial;
	/** Marks drawn last frame. */
	readonly drawn: number;
	/** The marks' instance buffer, CRACK_STRIDE floats a mark, as the shader reads it. */
	readonly buffer: Float32Array;
	/** Two a mark, at the cap: what the pool can cost at most. */
	readonly triangles: number;
	/** Draws `pool`'s marks at `now`, seconds on the cracks' clock. */
	frame(pool: CrackPool, now: number): void;
	dispose(): void;
}

export function createCrackView(scene: Scene, capacity: number, look: CrackLook): CrackView {
	const material = new ShaderMaterial(
		'hopCracks',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'world0', 'world1', 'world2', 'world3'],
			uniforms: ['viewProjection', 'eye', 'hazeRange', 'time', 'ink', 'dent', 'dentAlpha'],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
	material.disableDepthWrite = true;
	material.backFaceCulling = false;
	coplanar(material, 'hopCrack');
	const v3 = (c: RGB) => new Vector3(c[0], c[1], c[2]);
	material.setVector3('ink', v3(look.ink));
	material.setVector3('dent', v3(look.dent));
	material.setFloat('dentAlpha', look.dentAlpha);
	material.setVector3('hazeRange', v3(look.hazeRange));

	const mesh = new Mesh('hopCracks', scene);
	const quad = new VertexData();
	quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
	quad.indices = [0, 1, 2, 0, 2, 3];
	quad.applyToMesh(mesh, false);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	// After the scorch and the holes: a crack across a scorched street shows over the soot.
	mesh.alphaIndex = 2;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	const buffer = new Float32Array(capacity * CRACK_STRIDE);
	mesh.thinInstanceSetBuffer('matrix', buffer, CRACK_STRIDE, false);
	mesh.thinInstanceCount = 0;
	// Hidden while there is nothing to draw: with no instances Babylon would draw the bare quad.
	mesh.isVisible = false;
	const eye = new Vector3();
	let drawn = 0;
	return {
		mesh,
		material,
		buffer,
		triangles: 2 * capacity,
		get drawn() {
			return drawn;
		},
		frame(pool, now) {
			drawn = writeCracks(pool, buffer);
			mesh.isVisible = drawn > 0;
			if (drawn === 0) return;
			// Each seed on a whole step, so the shader's rounding gives it back exactly (#1107).
			for (let i = 0; i < drawn; i++)
				buffer[i * CRACK_STRIDE + SEED_SLOT] = steadySeed(buffer[i * CRACK_STRIDE + SEED_SLOT]!);
			mesh.thinInstanceCount = drawn;
			mesh.thinInstanceBufferUpdated('matrix');
			const camera = scene.activeCamera;
			if (camera) eye.copyFrom(camera.globalPosition);
			material.setVector3('eye', eye);
			material.setFloat('time', now);
		},
		dispose() {
			mesh.dispose(false, false);
			material.dispose();
		}
	};
}
