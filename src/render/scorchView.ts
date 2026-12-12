// Scorch marks (#414), drawn from core/exhaust/scorch's pool: each mark a
// quad lying on the surface it burned, its soft ragged soot made in the
// fragment shader (no texture). Fresh, its middle glows ember-warm; within a
// few seconds it has cooled to black; it holds, then fades out.
//
// One mesh, one draw call: thin instances, each a mark's SCORCH_STRIDE floats
// (the matrix slot, read here as world0..world3). The quad is lifted a few
// centimetres off its face along the normal and pulled forward in depth
// (zOffset), so it never fights the wall or street under it; it tests depth
// and writes none. Premultiplied alpha lays the soot over what is under it and
// adds the ember on in the same pass. Drawn before the smoke (alphaIndex), so
// a column rising off a scorched street covers its mark.
//
// Unlit: soot is near black in sun and shade alike. Hazed like the city, by
// fading out, so a far mark sinks into the air with the street it is on.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
	COOL_SECONDS,
	HOLD_SECONDS,
	LIFE_SECONDS,
	SCORCH_STRIDE,
	writeScorches,
	type ScorchPool
} from '../core/exhaust/scorch';
import { WORLD_GROUP } from './groups';
import { coplanar } from './coplanar';

type RGB = readonly [number, number, number];

export interface ScorchLook {
	/** The soot: near black, a little warm. */
	readonly soot: RGB;
	/** How dark the soot lays at full strength, 0..1. */
	readonly opacity: number;
	/** The ember while it is fresh: its hot centre, and the red it cools through. */
	readonly ember: readonly [RGB, RGB];
	/** The city's haze: near (m), far (m), and how much at far. */
	readonly hazeRange: RGB;
}

/**
 * Sooty and soft: warm brown-black, an orange ember at the heart while fresh.
 * Taste call (colour-lighting): a guess, not yet seen by David (Taste.md, #414).
 */
export const SCORCH_LOOK: Omit<ScorchLook, 'hazeRange'> = {
	soot: [0.045, 0.036, 0.03],
	opacity: 0.82,
	ember: [
		[1, 0.62, 0.22],
		[0.85, 0.2, 0.04]
	]
};

/** Metres the quad stands off its face. */
const LIFT = 0.04;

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
void main(void) {
	vec3 centre = world0.xyz;
	float size = world0.w;
	vec3 t = world1.xyz;
	float stretch = world1.w;
	vec3 n = world2.xyz;
	vec3 b = cross(n, t);
	vec3 p = centre + n * ${f(LIFT)} + t * position.x * size * stretch + b * position.y * size;
	float h = smoothstep(hazeRange.x, hazeRange.y, length(p - eye)) * hazeRange.z;
	vCorner = position.xy;
	// seed, birth, strength, haze
	vMark = vec4(world2.w, world3.x, world3.y, h);
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
uniform float time;
uniform vec3 soot;
uniform float opacity;
uniform vec3 emberHot;
uniform vec3 emberCool;
varying vec2 vCorner;
varying vec4 vMark;
void main(void) {
	float seed = vMark.x, age = time - vMark.y, strength = vMark.z, h = vMark.w;
	// core/exhaust/scorch scorchLook.
	float ember = 1.0 - smoothstep(0.0, ${f(COOL_SECONDS)}, age);
	float fade = 1.0 - smoothstep(${f(HOLD_SECONDS)}, ${f(LIFE_SECONDS)}, age);
	if (age < 0.0 || fade <= 0.0) discard;
	float r = length(vCorner);
	float a = atan(vCorner.y, vCorner.x);
	// A ragged edge, different for every mark.
	float s = seed * 6.2832;
	float edge = 0.82 + 0.07 * sin(a * 3.0 + s * 3.0) + 0.04 * sin(a * 5.0 + s * 5.0)
		+ 0.02 * sin(a * 9.0 + s * 11.0);
	if (r >= edge) discard;
	// Soft: darkest in the middle, falling off to nothing at the edge, with
	// faint streaks thrown out from the middle as the gas spread.
	float u = r / edge;
	float body = 1.0 - smoothstep(0.1, 1.0, u);
	body = pow(body, 1.5);
	float streaks = 0.9 + 0.1 * sin(a * 7.0 + s * 7.0) * sin(a * 4.0 - s * 3.0);
	float o = clamp(opacity * strength * body * mix(1.0, streaks, u) * fade * (1.0 - h), 0.0, 1.0);
	// The ember: hot at the heart while fresh, through red as it cools.
	float heart = (1.0 - smoothstep(0.0, 0.5, u)) * ember * ember * strength;
	vec3 glow = mix(emberCool, emberHot, ember) * heart * (1.0 - h);
	gl_FragColor = vec4(soot * o + glow, o);
}`;

export interface ScorchView {
	readonly mesh: Mesh;
	readonly material: ShaderMaterial;
	/** Marks drawn last frame. */
	readonly drawn: number;
	/** Draws `pool`'s live marks at `now`, seconds on the scorch clock. */
	frame(pool: ScorchPool, now: number): void;
	dispose(): void;
}

export function createScorchView(scene: Scene, capacity: number, look: ScorchLook): ScorchView {
	const material = new ShaderMaterial(
		'scorch',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'world0', 'world1', 'world2', 'world3'],
			uniforms: [
				'viewProjection',
				'eye',
				'hazeRange',
				'time',
				'soot',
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
	coplanar(material, 'scorch');
	const v3 = (c: RGB) => new Vector3(c[0], c[1], c[2]);
	material.setVector3('soot', v3(look.soot));
	material.setFloat('opacity', look.opacity);
	material.setVector3('emberHot', v3(look.ember[0]));
	material.setVector3('emberCool', v3(look.ember[1]));
	material.setVector3('hazeRange', v3(look.hazeRange));

	const mesh = new Mesh('scorch', scene);
	const quad = new VertexData();
	quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
	quad.indices = [0, 1, 2, 0, 2, 3];
	quad.applyToMesh(mesh, false);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	// Before the smoke and the fires (default alphaIndex): they rise over it.
	mesh.alphaIndex = 0;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	const buffer = new Float32Array(capacity * SCORCH_STRIDE);
	mesh.thinInstanceSetBuffer('matrix', buffer, SCORCH_STRIDE, false);
	mesh.thinInstanceCount = 0;
	// Hidden while there is nothing to draw: with no instances Babylon would draw the bare quad.
	mesh.isVisible = false;
	const eye = new Vector3();
	let drawn = 0;
	return {
		mesh,
		material,
		get drawn() {
			return drawn;
		},
		frame(pool, now) {
			drawn = writeScorches(pool, now, buffer);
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
