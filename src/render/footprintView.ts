// Footprints (#839), drawn from core/foes/footprints' pool: where a walking
// pod's foot came down, a dark pressed-in print on the street, sidewalk or
// roof, fading out over time. In the cel/ink look of the city's other damage
// (the bullet holes #483, the scorch #414): two flat tones, a darker inked rim
// round a dark fill, the foot's shape made in the fragment shader (no
// texture): the Regult's two splayed toes, heel and spur; the Glaug's broad
// pad and three hooks. Side B's is mirrored.
//
// One mesh, one draw call: thin instances, each a print's FOOTPRINT_STRIDE
// floats (the matrix slot, read here as world0..world3). Lifted a hair off its
// face and pulled forward by render/decalDepth, so it never fights the street
// under it; it tests depth and writes none, so prints that overlap blend.
// core/foes/footprints lays a print only where all of it sits on its face,
// so none hangs over a kerb or an edge.
//
// Drawn first of the marks on the street (alphaIndex): the scorch and the
// bullet holes lie over it, the smoke over all of them. Unlit, like them, and
// hazed like the city by fading out.
//
// Its triangles: two a print, FOOTPRINT_CAP at most (80; 40 on low power),
// counted in the effects' slice of the city's line (core/city/fxBudget, #519):
// render/city/footprintKit claims the 'footprints' share.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
	FOOTPRINT_STRIDE,
	WIDTH,
	writeFootprints,
	type FootprintPool
} from '../core/foes/footprints';
import { decalDepth } from './decalDepth';
import { WORLD_GROUP } from './groups';

type RGB = readonly [number, number, number];

export interface FootprintLook {
	/** The pressed-in print's fill. */
	readonly fill: RGB;
	/** How dark the fill lays, 0..1. */
	readonly fillOpacity: number;
	/** The inked rim round it. */
	readonly ink: RGB;
	readonly inkOpacity: number;
	/** The rim's width, as a share of the print's half-length. */
	readonly rim: number;
	/** The city's haze: near (m), far (m), and how much at far. */
	readonly hazeRange: RGB;
}

/**
 * A dark grey-brown fill at half strength under a near-black inked rim.
 * Taste call (colour-lighting): a guess, not yet seen by David (Taste.md, #839).
 */
export const FOOTPRINT_LOOK: Omit<FootprintLook, 'hazeRange'> = {
	fill: [0.075, 0.068, 0.062],
	fillOpacity: 0.5,
	ink: [0.018, 0.016, 0.014],
	inkOpacity: 0.85,
	rim: 0.07
};

/** Metres the quad stands off its face: under the scorch (0.04) and the holes (0.05). */
const LIFT = 0.025;

const f = (x: number) => x.toFixed(3);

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
varying vec2 vLocal;
varying vec3 vPrint;
void main(void) {
	vec3 centre = world0.xyz;
	float half_ = world0.w;
	vec3 t = world1.xyz;
	vec3 n = world2.xyz;
	vec3 b = cross(n, t);
	// x across the foot, y along it (its toes +y), in half-lengths.
	vec2 local = vec2(position.x * ${f(WIDTH)}, position.y);
	vec3 p = centre + n * ${f(LIFT)} + (b * local.x + t * local.y) * half_;
	float h = smoothstep(hazeRange.x, hazeRange.y, length(p - eye)) * hazeRange.z;
	// Side B's foot is side A's, mirrored.
	vLocal = vec2(local.x * sign(world2.w), local.y);
	// shape, fade, haze
	vPrint = vec3(abs(world2.w), world1.w, h);
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 fill;
uniform float fillOpacity;
uniform vec3 ink;
uniform float inkOpacity;
uniform float rim;
varying vec2 vLocal;
varying vec3 vPrint;
float capsule(vec2 p, vec2 a, vec2 b, float r) {
	vec2 pa = p - a, ba = b - a;
	float k = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
	return length(pa - ba * k) - r;
}
float oval(vec2 p, vec2 c, vec2 r) {
	return (length((p - c) / r) - 1.0) * min(r.x, r.y);
}
float rounded(vec2 p, vec2 c, vec2 h, float r) {
	vec2 d = abs(p - c) - h + r;
	return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
}
float smin(float a, float b, float k) {
	float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
	return mix(b, a, h) - k * h * (1.0 - h);
}
void main(void) {
	float shape = vPrint.x, fade = vPrint.y, h = vPrint.z;
	vec2 p = vLocal;
	float d;
	if (shape < 1.5) {
		// The Regult's foot: a heel, two toes splayed forward (the outer one longer), a spur behind.
		d = oval(p, vec2(0.0, -0.28), vec2(0.34, 0.5));
		d = smin(d, capsule(p, vec2(-0.06, -0.02), vec2(-0.3, 0.8), 0.16), 0.08);
		d = smin(d, capsule(p, vec2(0.06, -0.02), vec2(0.27, 0.7), 0.16), 0.08);
		d = smin(d, capsule(p, vec2(0.0, -0.7), vec2(0.0, -0.93), 0.08), 0.05);
	} else {
		// The Glaug's: a broad pad, three hooks ahead of it.
		d = rounded(p, vec2(0.0, -0.18), vec2(0.42, 0.6), 0.18);
		d = min(d, capsule(p, vec2(-0.26, 0.45), vec2(-0.36, 0.9), 0.08));
		d = min(d, capsule(p, vec2(0.0, 0.47), vec2(0.0, 0.95), 0.08));
		d = min(d, capsule(p, vec2(0.26, 0.45), vec2(0.36, 0.9), 0.08));
	}
	if (d > 0.015) discard;
	float inside = 1.0 - smoothstep(0.0, 0.015, d);
	// The inked rim, then the flat fill: two tones, a soft step between.
	float edge = smoothstep(-rim - 0.012, -rim, d);
	vec3 colour = mix(fill, ink, edge);
	float o = mix(fillOpacity, inkOpacity, edge) * inside * fade * (1.0 - h);
	gl_FragColor = vec4(colour * o, o);
}`;

export interface FootprintView {
	readonly mesh: Mesh;
	readonly material: ShaderMaterial;
	/** Prints drawn last frame. */
	readonly drawn: number;
	/** Two a print, at the cap: what the pool can cost at most. */
	readonly triangles: number;
	/** Draws `pool`'s prints at `now`, seconds on the prints' clock. */
	frame(pool: FootprintPool, now: number): void;
	dispose(): void;
}

export function createFootprintView(
	scene: Scene,
	capacity: number,
	look: FootprintLook
): FootprintView {
	const material = new ShaderMaterial(
		'footprints',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'world0', 'world1', 'world2', 'world3'],
			uniforms: [
				'viewProjection',
				'eye',
				'hazeRange',
				'fill',
				'fillOpacity',
				'ink',
				'inkOpacity',
				'rim'
			],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
	material.disableDepthWrite = true;
	material.backFaceCulling = false;
	decalDepth(material);
	const v3 = (c: RGB) => new Vector3(c[0], c[1], c[2]);
	material.setVector3('fill', v3(look.fill));
	material.setFloat('fillOpacity', look.fillOpacity);
	material.setVector3('ink', v3(look.ink));
	material.setFloat('inkOpacity', look.inkOpacity);
	material.setFloat('rim', look.rim);
	material.setVector3('hazeRange', v3(look.hazeRange));

	const mesh = new Mesh('footprints', scene);
	const quad = new VertexData();
	quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
	quad.indices = [0, 1, 2, 0, 2, 3];
	quad.applyToMesh(mesh, false);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	// Before the wreck scorch (-1), the jets' scorch (0) and the holes (1): they lie over it.
	mesh.alphaIndex = -2;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	const buffer = new Float32Array(capacity * FOOTPRINT_STRIDE);
	mesh.thinInstanceSetBuffer('matrix', buffer, FOOTPRINT_STRIDE, false);
	mesh.thinInstanceCount = 0;
	// Hidden while there is nothing to draw: with no instances Babylon would draw the bare quad.
	mesh.isVisible = false;
	const eye = new Vector3();
	let drawn = 0;
	return {
		mesh,
		material,
		triangles: 2 * capacity,
		get drawn() {
			return drawn;
		},
		frame(pool, now) {
			drawn = writeFootprints(pool, now, buffer);
			mesh.isVisible = drawn > 0;
			if (drawn === 0) return;
			mesh.thinInstanceCount = drawn;
			mesh.thinInstanceBufferUpdated('matrix');
			const camera = scene.activeCamera;
			if (camera) eye.copyFrom(camera.globalPosition);
			material.setVector3('eye', eye);
		},
		dispose() {
			mesh.dispose(false, false);
			material.dispose();
		}
	};
}
