// Smoke and fire (#402), drawn from core/smoke/system's pool: every puff a
// camera-facing quad, its lumpy shape made in the fragment shader (no texture).
// Since #1303 every puff is the intruder's boom's cel puff (render/celPuff):
// flat, its lit side and shaded side in hard steps by the key light, an ink
// outline in the look's rim colour; a flame is the boom's fire, a white-hot
// centre that shrinks as it ages, cooling to the fire's orange and red-inked.
// Before #1303 they were soft, falling off to nothing, with a soft rim and an
// added-on glowing flame: David asked for "all explosions and smoke" in the
// boom's look.
//
// One mesh, one draw call: thin instances, each a puff's 16 floats (the
// matrix slot, read here as world0..world3, see SPRITE_STRIDE). Premultiplied
// alpha lays smoke and flames over what is behind them in the same
// pass; the puffs come sorted far to near, so they never flicker against each
// other. Depth is tested (a building hides the smoke behind it) but not written.
//
// A puff fades out as the eye comes into it (NEAR_FADE), and past the
// overdraw budget the farthest puffs fade and drop out (writeSprites), so a
// column that fills the screen stays cheap.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import {
	NEAR_FADE,
	SPRITE_STRIDE,
	writeSprites,
	type SmokeEye,
	type SmokeSystem,
	type Sprite
} from '../core/smoke/system';
import { CEL_PUFF_GLSL, CEL_UNIFORMS, setCelFire } from './celPuff';
import { WORLD_GROUP } from './groups';

type RGB = readonly [number, number, number];

export interface SmokeLook {
	/** Smoke on its lit side, in its middle band, and in shade. */
	readonly lit: RGB;
	readonly mid: RGB;
	readonly shade: RGB;
	/** What a puff's colour is multiplied by at tone 1 (sooty, by the fire). */
	readonly dark: RGB;
	/** The soft rim's colour, and how much of it shows. */
	readonly rim: RGB;
	readonly rimStrength: number;
	/** Toward the light, world space. */
	readonly key: RGB;
	/** The haze colour, and its near, far (m) and amount at far. */
	readonly haze: RGB;
	readonly hazeRange: RGB;
}

/**
 * The evacuation's smoke in Macross City's pastel cel look (#242): pale grey
 * lit, lilac-grey in shade, sooty by the fire. Taste call (colour-lighting): a
 * guess, not yet seen by David.
 */
export const CITY_SMOKE_LOOK: Omit<SmokeLook, 'key' | 'haze' | 'hazeRange'> = {
	lit: [0.93, 0.93, 0.95],
	mid: [0.8, 0.8, 0.87],
	shade: [0.64, 0.63, 0.74],
	dark: [0.5, 0.49, 0.53],
	rim: [0.36, 0.35, 0.46],
	rimStrength: 0.45
};

const f = (x: number) => x.toFixed(3);

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 world0;
attribute vec4 world1;
attribute vec4 world2;
uniform mat4 viewProjection;
uniform mat4 view;
uniform vec3 eye;
uniform vec3 hazeRange;
varying vec2 vCorner;
varying vec4 vPuff;
varying vec3 vMore;
void main(void) {
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	vec3 centre = world0.xyz;
	float r = world0.w;
	float d = length(centre - eye);
	// The near fade: core/smoke/system nearFade.
	float alpha = world1.x * smoothstep(${f(NEAR_FADE[0])} * r, ${f(NEAR_FADE[1])} * r, d);
	if (alpha <= 0.003) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		vCorner = vec2(0.0);
		vPuff = vec4(0.0);
		vMore = vec3(0.0);
		return;
	}
	vec3 p = centre + (right * position.x + up * position.y * world2.x) * r;
	vCorner = position.xy;
	vPuff = vec4(alpha, world1.y, world1.z, world1.w);
	vMore = vec3(world2.y, world2.z, smoothstep(hazeRange.x, hazeRange.y, d) * hazeRange.z);
	gl_Position = viewProjection * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
uniform mat4 view;
uniform vec3 key;
uniform vec3 lit;
uniform vec3 mid;
uniform vec3 shade;
uniform vec3 dark;
uniform vec4 rim;
uniform vec3 haze;
varying vec2 vCorner;
varying vec4 vPuff;
varying vec3 vMore;
${CEL_PUFF_GLSL}
void main(void) {
	float alpha = vPuff.x, tone = vPuff.y, turn = vPuff.z, seed = vPuff.w;
	float flame = vMore.x, age = vMore.y, h = vMore.z;
	// The lumpy edge, turning with the puff.
	float ca = cos(turn), sa = sin(turn);
	vec2 corner = vec2(ca * vCorner.x + sa * vCorner.y, -sa * vCorner.x + ca * vCorner.y);
	float edge = celEdge(corner, seed);
	float rr = length(vCorner);
	if (alpha <= 0.003 || rr >= edge) discard;
	// A sphere's normal across the quad, lit in hard steps like the city's.
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	vec3 back = -vec3(view[0][2], view[1][2], view[2][2]);
	vec3 n = normalize(right * vCorner.x + up * vCorner.y + back * sqrt(max(0.0, 1.0 - rr * rr)));
	float l = dot(n, key) * 0.5 + 0.5;
	vec3 body = l > 0.64 ? lit : mid;
	body *= mix(vec3(1.0), dark, tone);
	vec3 s = shade * mix(vec3(1.0), dark, tone);
	// A flame is the boom's fire: white-hot fresh, cooling to orange as it ages.
	float heat = flame > 0.5 ? mix(1.0, 0.3, age) : 0.0;
	vec3 c = celPuff(corner, edge, seed, heat, l < 0.4, body, s, rim.rgb, min(1.0, rim.a * 1.4), 0.07);
	c = mix(c, haze, h);
	// Near solid until late in its fade, as the boom's: a see-through cel shows
	// every outline behind it, and a column of them reads as tangled line.
	float o = smoothstep(0.0, 0.35, alpha);
	gl_FragColor = vec4(c * o, o);
}`;

export interface SmokeView {
	readonly mesh: Mesh;
	readonly material: ShaderMaterial;
	/** Puffs drawn last frame. */
	readonly drawn: number;
	/** Draws `system`'s live puffs at `now` (its clock, seconds), within `budget` screens of overdraw, each as see-through as `thin` says. */
	frame(system: SmokeSystem, now: number, budget: number, thin?: (p: Sprite) => number): void;
	dispose(): void;
}

export function createSmokeView(
	scene: Scene,
	name: string,
	capacity: number,
	look: SmokeLook
): SmokeView {
	const material = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'world0', 'world1', 'world2'],
			uniforms: [
				'viewProjection',
				'view',
				'eye',
				'hazeRange',
				'key',
				'lit',
				'mid',
				'shade',
				'dark',
				'rim',
				'haze',
				...CEL_UNIFORMS
			],
			needAlphaBlending: true
		}
	);
	// Smoke and flames both laid over, in one pass.
	material.alphaMode = Constants.ALPHA_PREMULTIPLIED;
	material.disableDepthWrite = true;
	material.backFaceCulling = false;
	const v3 = (c: RGB) => new Vector3(c[0], c[1], c[2]);
	material.setVector3('key', v3(look.key).normalize());
	material.setVector3('lit', v3(look.lit));
	material.setVector3('mid', v3(look.mid));
	material.setVector3('shade', v3(look.shade));
	material.setVector3('dark', v3(look.dark));
	material.setVector4('rim', new Vector4(look.rim[0], look.rim[1], look.rim[2], look.rimStrength));
	setCelFire(material);
	material.setVector3('haze', v3(look.haze));
	material.setVector3('hazeRange', v3(look.hazeRange));

	const mesh = new Mesh(name, scene);
	const quad = new VertexData();
	quad.positions = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0];
	quad.indices = [0, 1, 2, 0, 2, 3];
	quad.applyToMesh(mesh, false);
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	const buffer = new Float32Array(capacity * SPRITE_STRIDE);
	mesh.thinInstanceSetBuffer('matrix', buffer, SPRITE_STRIDE, false);
	mesh.thinInstanceCount = 0;
	// Hidden while there is nothing to draw: with no instances Babylon would draw the bare quad.
	// Not by setEnabled, which is its owner's (the arrival shows and hides the city's meshes).
	mesh.isVisible = false;

	const eye = { x: 0, y: 0, z: 0 };
	const look3 = { x: 0, y: 0, z: 1 };
	const smokeEye: SmokeEye = { at: eye, look: look3, fov: 0.8, aspect: 16 / 9 };
	const forward = new Vector3();
	const eyeV = new Vector3();
	let drawn = 0;
	return {
		mesh,
		material,
		get drawn() {
			return drawn;
		},
		frame(system, now, budget, thin) {
			const camera = scene.activeCamera;
			if (!camera || !mesh.isEnabled()) return;
			eyeV.copyFrom(camera.globalPosition);
			camera.getDirectionToRef(Vector3.Forward(), forward);
			eye.x = eyeV.x;
			eye.y = eyeV.y;
			eye.z = eyeV.z;
			look3.x = forward.x;
			look3.y = forward.y;
			look3.z = forward.z;
			const engine = scene.getEngine();
			(smokeEye as { fov: number }).fov = camera.fov;
			(smokeEye as { aspect: number }).aspect = engine.getAspectRatio(camera) || 16 / 9;
			drawn = writeSprites(system, now, smokeEye, buffer, budget, thin);
			mesh.isVisible = drawn > 0;
			if (drawn > 0) {
				mesh.thinInstanceCount = drawn;
				mesh.thinInstanceBufferUpdated('matrix');
			}
			material.setVector3('eye', eyeV);
		},
		dispose() {
			mesh.dispose(false, false);
			material.dispose();
		}
	};
}
