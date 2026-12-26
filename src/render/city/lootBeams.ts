// Loot beams (#556): a thin column of light standing on every pickup, in its kind's colour (core/onfoot/loot LOOT_LOOK, the radar's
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
// Up close it sharpens (#838, LOOT_BEAMS.sharp): adding its light over a pale
// wall indoors summed past white and the bloom blurred the clip, so near the
// eye it blends from adding to covering (premultiplied alpha, Porter-Duff
// over): never brighter than its colour or the wall, nothing to bloom, the
// core and bands crisp. Beyond `sharp.far` its alpha is 0 and it adds c·a²,
// the very sum the old additive blend made. `?beam=old` keeps it adding.
//
// Under an open sky (#3185, TOWN_BEAMS: the Earth town) added light is lost, so
// there it covers from range too, with a darker edge, and fades out at 150 m.
//
// Two triangles a beam, the 32 nearest the eye: claimed from the effects'
// slice (core/city/fxBudget, #519). Rewritten only when the pickups change or
// the eye has moved a few metres.
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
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
	TOWN_BEAMS,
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
uniform vec4 sharp;
varying vec2 vUv;
varying vec3 vColor;
varying float vFar;
varying float vSharp;
void main() {
#include<instancesVertex>
	vec3 base = finalWorld[3].xyz;
	vec3 toEye = eye - base;
	vec2 flat2 = toEye.xz;
	float l = length(flat2);
	vec2 side = l > 1e-3 ? vec2(flat2.y, -flat2.x) / l : vec2(1.0, 0.0);
	// Sharpness (#838, loot.ts beamSharpness): by the distance to the column.
	float d = length(vec2(l, max(0.0, toEye.y - size.z)));
	float k = sharp.w * (1.0 - smoothstep(sharp.x, sharp.y, d));
	float width = mix(max(size.x, length(toEye) * size.y), sharp.z, k);
	vec3 w = base + vec3(side.x, 0.0, side.y) * position.x * width + vec3(0.0, position.y * size.z, 0.0);
	vUv = uv;
	vColor = beamColor;
	vFar = length(w - eye);
	vSharp = k;
	gl_Position = viewProjection * vec4(w, 1.0);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vColor;
varying float vFar;
varying float vSharp;
uniform vec3 hazeRange;
uniform vec2 glow;
uniform vec2 cover;
uniform vec3 day;
uniform vec3 edge;
uniform vec2 fade;
void main() {
	// By day (TOWN_BEAMS) it covers at range too; up close it is the city's. 0 in the city.
	float open = day.x * (1.0 - vSharp);
	// Across: a hard core and a dimmer rim. Up: three flat bands, fading.
	bool core = abs(vUv.x * 2.0 - 1.0) < 0.34;
	float across = core ? 1.0 : mix(glow.y, day.z / day.y, open);
	float up = 1.0 - floor(vUv.y * 3.0) / 3.0;
	float h = smoothstep(hazeRange.x, hazeRange.y, vFar) * hazeRange.z;
	float a = across * up * mix(glow.x, 1.0, open) * (1.0 - h) * (1.0 - smoothstep(fade.x, fade.y, vFar));
	// Premultiplied over (loot.ts beamPixel): adds c·a² at range, covers up
	// close in its colour held under the peak luma.
	float gain = min(1.0, cover.y / max(dot(vColor, vec3(0.2126, 0.7152, 0.0722)), 1e-3));
	float over = a * mix(cover.x, day.y, open);
	float k = vSharp + open;
	vec3 colour = core ? vColor : mix(vColor, edge, open);
	gl_FragColor = vec4(colour * mix(a * a, gain * over, k), k * over);
}`;

export interface LootBeams {
	/** This frame: the pickups still to take, and the eye. */
	frame(points: readonly LootPoint[], eye: Vec3): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	/** The pickups a beam stands on now, nearest first (#1400: for the tests). */
	drawn(): readonly LootPoint[];
	dispose(): void;
}

export function createLootBeams(
	scene: Scene,
	look: CityLook,
	lowPower: boolean,
	sharpen = true
): LootBeams {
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
			uniforms: [
				'world',
				'viewProjection',
				'eye',
				'size',
				'sharp',
				'hazeRange',
				'glow',
				'cover',
				'day',
				'edge',
				'fade'
			],
			needAlphaBlending: true
		}
	);
	// src + dst·(1 − srcα): with α 0 (at range, or `?beam=old`) the old additive sum.
	mat.alphaMode = Constants.ALPHA_PREMULTIPLIED_PORTERDUFF;
	mat.backFaceCulling = false;
	mat.disableDepthWrite = true;
	mat.setVector3('size', new Vector3(LOOT_BEAMS.width, LOOT_BEAMS.widen, BEAM_HEIGHT));
	const { near, far, width, cover, peak } = LOOT_BEAMS.sharp;
	mat.setVector4('sharp', new Vector4(near, far, width, sharpen ? 1 : 0));
	mat.setVector2('cover', new Vector2(cover, peak));
	mat.setVector3('hazeRange', new Vector3(...look.hazeRange));
	mat.setVector2('glow', new Vector2(0.85, 0.4));
	// An open place's sun (#3185): the Earth town. Elsewhere none of it counts.
	const open = !!look.sun;
	const [fadeFrom, gone] = open ? TOWN_BEAMS.fade : [1e6, 2e6];
	mat.setVector3('day', new Vector3(open ? 1 : 0, TOWN_BEAMS.core, TOWN_BEAMS.rim));
	mat.setVector3('edge', new Vector3(...TOWN_BEAMS.edge));
	mat.setVector2('fade', new Vector2(fadeFrom, gone));
	// Picked out to a step past where it has faded, so none pops in.
	const reach = open ? gone + LOOT_BEAMS.restep : LOOT_BEAMS.reach;
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	// After the houses' glass, which would wash out one standing before a window (glass writes no depth).
	if (open) mesh.alphaIndex = Number.POSITIVE_INFINITY;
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
	let drawn: readonly LootPoint[] = [];
	const from = { x: Infinity, y: 0, z: 0 };
	const at = new Vector3();

	function lay(points: readonly LootPoint[], eye: Vec3) {
		const near = nearestLoot(points, eye, cap, reach);
		drawn = near;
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
		drawn: () => drawn,
		dispose() {
			mesh.dispose();
			mat.dispose();
		}
	};
}
