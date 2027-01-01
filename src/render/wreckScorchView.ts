// Wreck scorch (#788), drawn from core/combat/wreckScorch's pool: where a foe
// was brought down, a big burnt smudge on the street, roof or floor under it.
// Each mark a quad lying on its face, its look made in the fragment shader (no
// texture): a solid sooty heart, blotched; a softer, ragged, streaked edge
// shading to scorched brown; an ember glow at the heart while it is fresh.
//
// One mesh, one draw call: thin instances, each a mark's WRECK_SCORCH_STRIDE
// floats (the matrix slot, read here as world0..world3). Lifted a few
// centimetres off its face and pulled forward by render/coplanar, so it
// never fights the street under it; it tests depth and writes none, so marks
// that overlap blend instead of fighting. Cut to its face's rectangle (the
// fourth vec4), so none of it hangs over a roof's edge or a kerb.
//
// Drawn first of the marks on the street (alphaIndex): the jets' scorch and
// the bullet holes lie over it, the smoke over all of them. Unlit, like them,
// and hazed like the city by fading out.
//
// Its triangles: two a mark, WRECK_SCORCH_CAP at most (48; 24 on low power),
// counted in the effects' slice of the city's line (core/city/fxBudget, #519):
// render/city/wreckScorchKit claims the 'wreckScorch' share.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
	EMBER_SECONDS,
	SPREAD_SECONDS,
	WRECK_SCORCH_STRIDE,
	writeWreckScorches,
	type WreckScorchPool
} from '../core/combat/wreckScorch';
import { coplanar } from './coplanar';
import { WORLD_GROUP } from './groups';

type RGB = readonly [number, number, number];

export interface WreckScorchLook {
	/** The soot at its heart: near black. */
	readonly soot: RGB;
	/** The scorched ground toward its edge: a burnt brown. */
	readonly char: RGB;
	/** How dark the heart lays, 0..1. */
	readonly opacity: number;
	/** The ember while it is fresh: its hot centre, and the red it cools through. */
	readonly ember: readonly [RGB, RGB];
	/** The city's haze: near (m), far (m), and how much at far. */
	readonly hazeRange: RGB;
	/** How much taller than wide each mark is drawn: 1 on the ground, more for a soot streak up a wall (#1710). */
	readonly stretch?: number;
}

/**
 * Near-black soot at the heart, burnt brown at the ragged edge, an orange
 * ember while fresh. Taste call (colour-lighting): a guess, not yet seen by
 * David (Taste.md, #788).
 */
export const WRECK_SCORCH_LOOK: Omit<WreckScorchLook, 'hazeRange'> = {
	soot: [0.022, 0.019, 0.017],
	char: [0.13, 0.09, 0.06],
	opacity: 0.94,
	ember: [
		[1, 0.55, 0.18],
		[0.7, 0.14, 0.03]
	]
};

/** How far out its ragged edge is, on average, of the way to its corner's 1. */
export const WRECK_SCORCH_EDGE = 0.8;

/** Metres the quad stands off its face: under the jets' scorch (0.04) and the holes (0.05). */
const LIFT = 0.03;

const f = (x: number) => x.toFixed(3);

const vertex = (stretch: number) => /* glsl */ `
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
varying vec2 vLocal;
varying vec4 vMark;
varying vec4 vClip;
void main(void) {
	vec3 centre = world0.xyz;
	float size = world0.w;
	vec3 t = world1.xyz;
	vec3 n = world2.xyz;
	vec3 b = cross(n, t);
	vec2 local = position.xy * size * vec2(1.0, ${f(stretch)});
	vec3 p = centre + n * ${f(LIFT)} + t * local.x + b * local.y;
	float h = smoothstep(hazeRange.x, hazeRange.y, length(p - eye)) * hazeRange.z;
	vCorner = position.xy;
	vLocal = local;
	// A seed of its own from where it lies, so no two marks look alike.
	float seed = fract(sin(dot(centre.xz, vec2(12.9898, 78.233))) * 43758.5453);
	// seed, birth, fade, haze
	vMark = vec4(seed, world2.w, world1.w, h);
	vClip = world3;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

/** Each mark's look, from its corner (-1 to 1), seed, birth, fade and haze: the Enforcer's beam's too (#4290, ./city/beamScorchKit). */
export const WRECK_SCORCH_FRAGMENT = /* glsl */ `
precision highp float;
uniform float time;
uniform vec3 soot;
uniform vec3 charColour;
uniform float opacity;
uniform vec3 emberHot;
uniform vec3 emberCool;
varying vec2 vCorner;
varying vec2 vLocal;
varying vec4 vMark;
varying vec4 vClip;
void main(void) {
	// Cut to its face: nothing past a roof's edge or a kerb.
	if (vLocal.x < vClip.x || vLocal.x > vClip.y || vLocal.y < vClip.z || vLocal.y > vClip.w) discard;
	float seed = vMark.x, age = time - vMark.y, fade = vMark.z, h = vMark.w;
	if (age < 0.0 || fade <= 0.0) discard;
	float r = length(vCorner);
	float a = atan(vCorner.y, vCorner.x);
	float s = seed * 6.2832;
	// A ragged edge, lobed and torn, different for every mark.
	float edge = ${f(WRECK_SCORCH_EDGE)} + 0.08 * sin(a * 3.0 + s * 3.0) + 0.05 * sin(a * 5.0 + s * 7.0)
		+ 0.03 * sin(a * 11.0 + s * 13.0) + 0.015 * sin(a * 23.0 - s * 5.0);
	if (r >= edge) discard;
	float u = r / edge;
	// Blotches across it: the burn is uneven.
	vec2 c = vCorner * 3.2;
	float blot = 0.5 + 0.25 * sin(c.x * 1.7 + s * 5.0) * sin(c.y * 2.1 - s * 3.0)
		+ 0.25 * sin((c.x + c.y) * 2.9 + s * 11.0);
	// Streaks thrown out from the heart as the wreck burst, at the edge only.
	float streaks = 0.75 + 0.25 * sin(a * 9.0 + s * 5.0) * sin(a * 5.0 - s * 2.0);
	// A wide solid heart, then a soft fall to nothing at the ragged edge.
	float heart = 1.0 - smoothstep(0.35 + 0.15 * blot, 0.72 + 0.1 * blot, u);
	float body = 0.85 * (1.0 - smoothstep(0.5, 1.0, u)) * mix(1.0, streaks, smoothstep(0.55, 1.0, u));
	body *= 0.8 + 0.2 * blot;
	// It spreads out from the heart as it comes down, under the kill's bloom.
	float spread = smoothstep(0.0, ${f(SPREAD_SECONDS)}, age);
	if (u > spread * 1.05) discard;
	float o = clamp(opacity * max(heart, body), 0.0, 1.0) * fade * (1.0 - h);
	vec3 colour = mix(soot, charColour, smoothstep(0.55, 1.0, u) * (0.6 + 0.4 * blot));
	// The ember: hot at the heart while fresh, through red as it cools.
	float ember = 1.0 - smoothstep(0.0, ${f(EMBER_SECONDS)}, age);
	float glowAt = (1.0 - smoothstep(0.0, 0.45, u)) * (0.6 + 0.4 * blot);
	vec3 glow = mix(emberCool, emberHot, ember) * glowAt * ember * ember * fade * (1.0 - h);
	gl_FragColor = vec4(colour * o + glow, o);
}`;

export interface WreckScorchView {
	readonly mesh: Mesh;
	readonly material: ShaderMaterial;
	/** Marks drawn last frame. */
	readonly drawn: number;
	/** Two a mark, at the cap: what the pool can cost at most. */
	readonly triangles: number;
	/** Draws `pool`'s marks at `now`, seconds on the scorch clock. */
	frame(pool: WreckScorchPool, now: number): void;
	dispose(): void;
}

export function createWreckScorchView(
	scene: Scene,
	capacity: number,
	look: WreckScorchLook,
	/** Its mesh's and material's name: a soot streak's own (#1710). */
	name = 'wreckScorch'
): WreckScorchView {
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: vertex(look.stretch ?? 1), fragmentSource: WRECK_SCORCH_FRAGMENT },
		{
			attributes: ['position', 'world0', 'world1', 'world2', 'world3'],
			uniforms: [
				'viewProjection',
				'eye',
				'hazeRange',
				'time',
				'soot',
				'charColour',
				'opacity',
				'emberHot',
				'emberCool'
			],
			needAlphaBlending: true
		}
	);
	material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
	material.disableDepthWrite = true;
	material.backFaceCulling = false;
	coplanar(material, 'wreckScorch');
	const v3 = (c: RGB) => new Vector3(c[0], c[1], c[2]);
	material.setVector3('soot', v3(look.soot));
	material.setVector3('charColour', v3(look.char));
	material.setFloat('opacity', look.opacity);
	material.setVector3('emberHot', v3(look.ember[0]));
	material.setVector3('emberCool', v3(look.ember[1]));
	material.setVector3('hazeRange', v3(look.hazeRange));

	const mesh = new Mesh(name, scene);
	const quad = new VertexData();
	quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
	quad.indices = [0, 1, 2, 0, 2, 3];
	quad.applyToMesh(mesh, false);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	// Before the jets' scorch (0) and the holes (1): they lie over it.
	mesh.alphaIndex = -1;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	const buffer = new Float32Array(capacity * WRECK_SCORCH_STRIDE);
	mesh.thinInstanceSetBuffer('matrix', buffer, WRECK_SCORCH_STRIDE, false);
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
			drawn = writeWreckScorches(pool, now, buffer);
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
