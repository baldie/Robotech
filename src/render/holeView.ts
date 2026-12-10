// Bullet holes (#483), drawn from core/gun/holes' pool: each mark a quad
// lying on the face its round struck, its look made in the fragment shader
// (no texture). A hole: a near-black pit, a ring of chipped, paler concrete
// round it, and soot thrown out past that. A scuff in grass: torn brown earth,
// darker where the round went in. Fresh, its middle glows for a moment.
//
// One mesh, one draw call: thin instances, each a mark's HOLE_STRIDE floats
// (the matrix slot, read here as world0..world3). Lifted a centimetre or two
// off its face and pulled forward by render/decalDepth, so it never fights the
// wall or street under it; it tests depth and writes none, so marks that
// overlap blend instead of fighting each other. Premultiplied alpha. Drawn
// with the scorch marks, before the smoke (alphaIndex).
//
// Unlit, like the scorch: a hole is dark in sun and shade alike. Hazed like
// the city, by fading out.
//
// Its triangles: two a mark, HOLE_CAP at most (384; 128 on low power), drawn
// only while a mark shows. They are not in the city's 450,000 line: like the
// smoke and car-fire pools (core/smoke/carFire) and the scorch (#414), it is a
// transient pool under a hard cap of two triangles an element, at most 400.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
	HOLE_HOLD,
	HOLE_LIFE,
	HOLE_STRIDE,
	HOT_SECONDS,
	writeHoles,
	type HolePool
} from '../core/gun/holes';
import { decalDepth } from './decalDepth';
import { WORLD_GROUP } from './groups';

type RGB = readonly [number, number, number];

export interface HoleLook {
	/** The pit: near black. */
	readonly pit: RGB;
	/** The chipped concrete round it, paler than the street. */
	readonly chip: RGB;
	/** The soot thrown round it. */
	readonly soot: RGB;
	/** The torn earth of a scuff in grass, and its burnt middle. */
	readonly earth: RGB;
	readonly burnt: RGB;
	/** The glow at the strike. */
	readonly hot: RGB;
	/** The city's haze: near (m), far (m), and how much at far. */
	readonly hazeRange: RGB;
}

/**
 * A dark pit, chipped grey rim, brown-black soot; brown earth in grass.
 * Taste call (materials, David's): a guess, not yet seen by David (#483).
 */
export const HOLE_LOOK: Omit<HoleLook, 'hazeRange'> = {
	pit: [0.018, 0.016, 0.015],
	chip: [0.5, 0.48, 0.45],
	soot: [0.05, 0.042, 0.035],
	earth: [0.2, 0.135, 0.075],
	burnt: [0.05, 0.035, 0.022],
	hot: [1, 0.55, 0.18]
};

/** Metres the quad stands off its face: a hair over the scorch's, so a hole in a scorched street shows on it. */
const LIFT = 0.05;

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
varying vec2 vCorner;
varying vec4 vMark;
varying float vRing;
void main(void) {
	vec3 centre = world0.xyz;
	float size = world0.w;
	vec3 n = world1.xyz;
	float seed = world1.w;
	vec3 t0 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
	vec3 b0 = cross(n, t0);
	// Each mark turned its own way.
	float turn = seed * 6.2832;
	vec3 t = t0 * cos(turn) + b0 * sin(turn);
	vec3 b = cross(n, t);
	vec3 p = centre + n * ${f(LIFT)} + (t * position.x + b * position.y) * size;
	float h = smoothstep(hazeRange.x, hazeRange.y, length(p - eye)) * hazeRange.z;
	vCorner = position.xy;
	// seed, birth, kind, haze
	vMark = vec4(seed, world2.x, world2.y, h);
	vRing = world2.z;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
uniform float time;
uniform vec3 pit;
uniform vec3 chip;
uniform vec3 soot;
uniform vec3 earth;
uniform vec3 burnt;
uniform vec3 hotColour;
varying vec2 vCorner;
varying vec4 vMark;
varying float vRing;
// Premultiplied 'over': the layer (colour c, alpha a) laid on what is under it.
vec4 over(vec4 under, vec3 c, float a) {
	return vec4(c * a + under.rgb * (1.0 - a), a + under.a * (1.0 - a));
}
void main(void) {
	float seed = vMark.x, age = time - vMark.y, kind = vMark.z, h = vMark.w;
	// core/gun/holes holeLook.
	if (age < 0.0 || age >= ${f(HOLE_LIFE)}) discard;
	float hot = max(0.0, 1.0 - age / ${f(HOT_SECONDS)});
	hot *= hot;
	float fade = 1.0 - smoothstep(${f(HOLE_HOLD)}, ${f(HOLE_LIFE)}, age);
	fade *= vRing * (1.0 - h);
	if (fade <= 0.0) discard;
	float r = length(vCorner);
	float a = atan(vCorner.y, vCorner.x);
	float s = seed * 6.2832;
	// A ragged edge, different for every mark.
	float edge = 0.86 + 0.07 * sin(a * 3.0 + s * 3.0) + 0.04 * sin(a * 7.0 + s * 5.0);
	if (r >= edge) discard;
	float u = r / edge;
	// Jagged, for the pit's lip and the chips.
	float jag = 0.5 + 0.25 * sin(a * 11.0 + s * 13.0) + 0.25 * sin(a * 17.0 - s * 7.0);
	vec4 o = vec4(0.0);
	if (kind < 0.5) {
		// The soot, streaked outward, thinning to the edge.
		float streaks = 0.75 + 0.25 * sin(a * 9.0 + s * 4.0) * sin(a * 5.0 - s * 2.0);
		o = over(o, soot, 0.8 * pow(1.0 - smoothstep(0.2, 1.0, u), 1.3) * streaks);
		// The chipped rim.
		float rim = smoothstep(0.16, 0.2, u) * (1.0 - smoothstep(0.3 + 0.08 * jag, 0.4 + 0.08 * jag, u));
		o = over(o, chip, 0.55 * rim * (0.5 + 0.5 * jag));
		// The pit.
		o = over(o, pit, 1.0 - smoothstep(0.15 + 0.04 * jag, 0.21 + 0.04 * jag, u));
	} else {
		// Torn earth, clods thrown out, burnt in the middle.
		float clods = 0.7 + 0.3 * sin(a * 6.0 + s * 9.0) * sin(a * 13.0 - s * 3.0);
		o = over(o, earth, 0.9 * (1.0 - smoothstep(0.3 + 0.2 * jag, 1.0, u)) * clods);
		o = over(o, burnt, 0.9 * (1.0 - smoothstep(0.12, 0.38 + 0.08 * jag, u)));
	}
	o *= fade;
	vec3 glow = hotColour * hot * (1.0 - smoothstep(0.0, 0.35, u)) * fade;
	gl_FragColor = vec4(o.rgb + glow, o.a);
}`;

export interface HoleView {
	readonly mesh: Mesh;
	readonly material: ShaderMaterial;
	/** Marks drawn last frame. */
	readonly drawn: number;
	/** Two a mark, at the cap: what the pool can cost at most. */
	readonly triangles: number;
	/** Draws `pool`'s marks at `now`, seconds on the holes' clock. */
	frame(pool: HolePool, now: number): void;
	dispose(): void;
}

export function createHoleView(scene: Scene, capacity: number, look: HoleLook): HoleView {
	const material = new ShaderMaterial(
		'bulletHoles',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'world0', 'world1', 'world2', 'world3'],
			uniforms: [
				'viewProjection',
				'eye',
				'hazeRange',
				'time',
				'pit',
				'chip',
				'soot',
				'earth',
				'burnt',
				'hotColour'
			],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
	material.disableDepthWrite = true;
	material.backFaceCulling = false;
	decalDepth(material);
	const v3 = (c: RGB) => new Vector3(c[0], c[1], c[2]);
	material.setVector3('pit', v3(look.pit));
	material.setVector3('chip', v3(look.chip));
	material.setVector3('soot', v3(look.soot));
	material.setVector3('earth', v3(look.earth));
	material.setVector3('burnt', v3(look.burnt));
	material.setVector3('hotColour', v3(look.hot));
	material.setVector3('hazeRange', v3(look.hazeRange));

	const mesh = new Mesh('bulletHoles', scene);
	const quad = new VertexData();
	quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
	quad.indices = [0, 1, 2, 0, 2, 3];
	quad.applyToMesh(mesh, false);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	// With the scorch, after it: a hole in a scorched street shows over the soot.
	mesh.alphaIndex = 1;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	const buffer = new Float32Array(capacity * HOLE_STRIDE);
	mesh.thinInstanceSetBuffer('matrix', buffer, HOLE_STRIDE, false);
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
			drawn = writeHoles(pool, now, buffer);
			mesh.isVisible = drawn > 0;
			if (drawn === 0) return;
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
