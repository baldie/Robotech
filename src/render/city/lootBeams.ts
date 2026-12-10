// Loot beams (#556): a thin column of light standing on every pickup in
// Macross City, in its kind's colour (core/onfoot/loot LOOT_LOOK, the radar's
// colours). David: "loot beams that are not larger than 1 story (so they don't
// stick out of rooftops)": a beam rises from the floor its pickup lies on to
// just under the slab above, so one indoors never pokes through the floor
// over it, and one on the street stands a storey tall.
//
// One mesh, one draw call: a quad a beam, thin instances, turned about the
// vertical to face the eye in the vertex shader, its colour a per-instance
// attribute. Additive, no depth write, under the city's haze. In the cel
// look: a hard bright core and a dimmer rim, fading upward in three flat
// bands, never a smooth glow (taste: ui, a guess not yet seen by David).
//
// Two triangles a beam, the 32 nearest the eye: claimed from the effects'
// slice (core/city/fxBudget, #519). Rewritten only when the pickups change or
// the eye has moved a few metres.
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import type { Vec3 } from '../../core/math';
import { claimFx } from '../../core/city/fxBudget';
import { SLAB, STOREY } from '../../core/city/interior';
import {
	LOOT_BEAMS,
	lootBeamTriangles,
	lootRgb,
	nearestLoot,
	type LootPoint
} from '../../core/onfoot/loot';
import { WORLD_GROUP } from '../groups';
import type { CityLook } from './looks';

/**
 * A beam's height over its floor (m): a storey less the slab over it and a
 * hand's room, so it stops under the ceiling (a floor's top stands at most
 * `LIFT` over its storey line, interior.ts).
 */
export const BEAM_HEIGHT = STOREY - SLAB - 0.2;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec3 beamColor;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 size;
varying vec2 vUv;
varying vec3 vColor;
varying float vFar;
void main() {
#include<instancesVertex>
	vec3 base = finalWorld[3].xyz;
	vec3 toEye = eye - base;
	vec2 flat2 = toEye.xz;
	float l = length(flat2);
	vec2 side = l > 1e-3 ? vec2(flat2.y, -flat2.x) / l : vec2(1.0, 0.0);
	float width = max(size.x, length(toEye) * size.y);
	vec3 w = base + vec3(side.x, 0.0, side.y) * position.x * width + vec3(0.0, position.y * size.z, 0.0);
	vUv = uv;
	vColor = beamColor;
	vFar = length(w - eye);
	gl_Position = viewProjection * vec4(w, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vFar;
uniform vec3 hazeRange;
uniform vec2 glow;
void main() {
	// Across: a hard core and a dimmer rim. Up: three flat bands, fading.
	float across = abs(vUv.x * 2.0 - 1.0) < 0.34 ? 1.0 : glow.y;
	float up = 1.0 - floor(vUv.y * 3.0) / 3.0;
	float h = smoothstep(hazeRange.x, hazeRange.y, vFar) * hazeRange.z;
	float a = across * up * glow.x * (1.0 - h);
	gl_FragColor = vec4(vColor * a, a);
}`;

export interface LootBeams {
	/** This frame: the pickups still to take, and the eye. */
	frame(points: readonly LootPoint[], eye: Vec3): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

export function createLootBeams(scene: Scene, look: CityLook, lowPower: boolean): LootBeams {
	const cap = LOOT_BEAMS.cap;
	// Counted (#519): the most it draws, every slot full, inside its share.
	claimFx('lootBeams', lowPower, lootBeamTriangles());
	const mesh = new Mesh('Loot beams', scene);
	const data = new VertexData();
	data.positions = [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0];
	data.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
	data.indices = [0, 1, 2, 0, 2, 3];
	data.applyToMesh(mesh, false);
	const mat = new ShaderMaterial(
		'Loot beams',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'uv', 'beamColor'],
			uniforms: ['world', 'viewProjection', 'eye', 'size', 'hazeRange', 'glow'],
			needAlphaBlending: true
		}
	);
	mat.alphaMode = Constants.ALPHA_ADD;
	mat.backFaceCulling = false;
	mat.disableDepthWrite = true;
	mat.setVector3('size', new Vector3(LOOT_BEAMS.width, LOOT_BEAMS.widen, BEAM_HEIGHT));
	mat.setVector3('hazeRange', new Vector3(...look.hazeRange));
	mat.setVector2('glow', new Vector2(0.85, 0.4));
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	const matrices = new Float32Array(cap * 16);
	const colours = new Float32Array(cap * 3);
	mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
	mesh.thinInstanceSetBuffer('beamColor', colours, 3, false);
	mesh.thinInstanceCount = 0;
	mesh.setEnabled(false);

	let shown: readonly LootPoint[] | null = null;
	const from = { x: Infinity, y: 0, z: 0 };
	const at = new Vector3();

	function lay(points: readonly LootPoint[], eye: Vec3) {
		const near = nearestLoot(points, eye, cap, LOOT_BEAMS.reach);
		near.forEach((p, i) => {
			matrices.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x, p.y, p.z, 1], i * 16);
			colours.set(lootRgb(p.kind), i * 3);
		});
		mesh.thinInstanceCount = near.length;
		mesh.setEnabled(near.length > 0);
		mesh.thinInstanceBufferUpdated('matrix');
		mesh.thinInstanceBufferUpdated('beamColor');
	}

	return {
		frame(points, eye) {
			const moved = Math.hypot(eye.x - from.x, eye.y - from.y, eye.z - from.z);
			if (points !== shown || moved > LOOT_BEAMS.restep) {
				shown = points;
				from.x = eye.x;
				from.y = eye.y;
				from.z = eye.z;
				lay(points, eye);
			}
			if (mesh.isEnabled()) {
				at.set(eye.x, eye.y, eye.z);
				mat.setVector3('eye', at);
			}
		},
		stats() {
			const n = mesh.isEnabled() ? mesh.thinInstanceCount : 0;
			return { drawCalls: n ? 1 : 0, triangles: 2 * n };
		},
		dispose() {
			mesh.dispose();
			mat.dispose();
		}
	};
}
