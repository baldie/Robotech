// The light under the street lamps (#2443, City lights in Options >
// Experimental): one soft disc in hard cel steps on the ground under each
// lamp's head, blended over the pavement and the road. One mesh, one draw
// call, no light and no pass. A lamp that is broken, or whose power is cut
// (#1055), takes its pool with it: `update` reads the lamps again when the
// props write them again. Not on phones (cityLights.ts pickCityLights).
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import type { CityLayout } from '../../core/city/layout';
import { groundAt } from '../../core/city/levels';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { POOL_WARM, WARM_THROUGH, type CityLights } from './cityLights';
import { HAZE_UNIFORMS, setHaze } from './haze';
import type { CityLook } from './looks';

/** Metres from a lamp's post to under its head, along its front (kits.ts: every lamp's arm is about this long). */
export const LAMP_ARM = 2.1;
/** Metres a pool lies over the lamp's own ground: over the road's lower face too, a kerb's height. */
const LIFT = 0.03;
/** A pool smaller than this (m), cut short by a terrace's edge, is not drawn. */
const LEAST = 2;

export interface Pool {
	readonly lamp: Placement;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly radius: number;
}

/** Where each lamp's light falls: under its head, short of any terrace's edge it would hang over. */
export function lampPools(layout: CityLayout, lamps: readonly Placement[], radius: number): Pool[] {
	const out: Pool[] = [];
	for (const lamp of lamps) {
		const x = lamp.x + Math.sin(lamp.yaw) * LAMP_ARM * lamp.scale;
		const z = lamp.z + Math.cos(lamp.yaw) * LAMP_ARM * lamp.scale;
		const level = groundAt(layout, lamp.x, lamp.z);
		const flat = (r: number) => {
			for (let k = 0; k < 8; k++) {
				const a = (k * Math.PI) / 4;
				if (Math.abs(groundAt(layout, x + Math.cos(a) * r, z + Math.sin(a) * r) - level) > 0.05)
					return false;
			}
			return true;
		};
		let r = radius;
		while (r >= LEAST && !flat(r)) r *= 0.75;
		if (r >= LEAST) out.push({ lamp, x, y: lamp.y + LIFT, z, radius: r });
	}
	return out;
}

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute float on;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec2 vDisc;
varying float vOn;
void main() {
	vec4 p = world * vec4(position, 1.0);
	vPos = p.xyz;
	vDisc = uv;
	vOn = on;
	// Out: no triangle at all, so a dark lamp costs no fill.
	gl_Position = on > 0.5 ? viewProjection * p : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const FRAGMENT = /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec2 vDisc;
varying float vOn;
uniform vec3 eye;
uniform vec3 hazeRange;
uniform vec3 colour;
uniform float strength;
void main() {
	float r = length(vDisc);
	float px = max(fwidth(r), 1e-3);
	// Three cel steps out from under the head, each edge antialiased.
	float a = 0.34 * clamp((1.0 - r) / px + 0.5, 0.0, 1.0)
		+ 0.33 * clamp((0.7 - r) / px + 0.5, 0.0, 1.0)
		+ 0.33 * clamp((0.4 - r) / px + 0.5, 0.0, 1.0);
	float h = smoothstep(hazeRange.x, hazeRange.y, length(vPos - eye)) * hazeRange.z;
	a *= strength * (1.0 - h * ${(1 - WARM_THROUGH).toFixed(2)});
	if (a < 0.004) discard;
	gl_FragColor = vec4(colour, a);
}`;

export interface LampPoolsView {
	readonly mesh: Mesh;
	readonly count: number;
	/** Reads every lamp again: those out lose their pool, those back get it. */
	update(): void;
	dispose(): void;
}

export function createLampPools(
	scene: Scene,
	layout: CityLayout,
	lamps: readonly Placement[],
	look: CityLook,
	pool: NonNullable<CityLights['pool']>,
	lit: (lamp: Placement) => boolean
): LampPoolsView {
	const pools = lampPools(layout, lamps, pool.radius);
	const positions: number[] = [];
	const uvs: number[] = [];
	const indices: number[] = [];
	pools.forEach((p, i) => {
		for (const [u, v] of [
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1]
		] as const) {
			positions.push(p.x + u * p.radius, p.y, p.z + v * p.radius);
			uvs.push(u, v);
		}
		const o = i * 4;
		indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
	});
	const on = new Float32Array(pools.length * 4).fill(1);
	const mesh = new Mesh('City lamp pools', scene);
	if (pools.length) {
		const data = new VertexData();
		data.positions = positions;
		data.uvs = uvs;
		data.indices = indices;
		data.applyToMesh(mesh, false);
		mesh.setVerticesBuffer(new VertexBuffer(scene.getEngine(), on, 'on', true, false, 1));
	}
	const mat = new ShaderMaterial(
		'City lamp pools',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'uv', 'on'],
			uniforms: ['world', 'viewProjection', 'eye', ...HAZE_UNIFORMS, 'colour', 'strength'],
			needAlphaBlending: true
		}
	);
	mat.alphaMode = Constants.ALPHA_COMBINE;
	mat.backFaceCulling = false;
	mat.disableDepthWrite = true;
	mat.setVector3('colour', new Vector3(...POOL_WARM));
	mat.setFloat('strength', pool.strength);
	setHaze(mat, look);
	coplanar(mat, 'lampPool');
	const eye = new Vector3();
	const follow = scene.onBeforeRenderObservable.add(() => {
		const camera = scene.activeCamera;
		if (camera) mat.setVector3('eye', eye.copyFrom(camera.globalPosition));
	});
	mesh.material = mat;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// On the ground: under every other blended thing (glass, smoke, the light shafts).
	mesh.alphaIndex = 0;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.doNotSyncBoundingInfo = true;
	mesh.freezeWorldMatrix();
	// Light on the ground: nothing to cast (#1650).
	noShadow([mesh], 'vfx');
	mesh.setEnabled(pools.length > 0);

	return {
		mesh,
		count: pools.length,
		update() {
			let changed = false;
			pools.forEach((p, i) => {
				const now = lit(p.lamp) ? 1 : 0;
				if (on[i * 4] === now) return;
				on.fill(now, i * 4, i * 4 + 4);
				changed = true;
			});
			if (changed) mesh.getVertexBuffer('on')?.update(on);
		},
		dispose() {
			scene.onBeforeRenderObservable.remove(follow);
			mesh.dispose();
			mat.dispose();
		}
	};
}
