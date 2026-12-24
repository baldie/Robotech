// The light under the street lamps (#2443, City lights,
// standard since #2625): one soft disc in hard cel steps on the ground under each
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
import { minusRects } from '../../core/city/bunker';
import { frontYaw } from '../../core/city/kits';
import type { CityLayout, Rect } from '../../core/city/layout';
import { groundAt } from '../../core/city/levels';
import { spacyOpening } from '../../core/city/ground';
import { mouthFootprints } from '../../core/city/tunnel';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { POOL_WARM, WARM_THROUGH, type CityLights } from './cityLights';
import { HAZE_UNIFORMS, setHaze } from './haze';
import type { CityLook } from './looks';
import { setLampsOver, type LampOver } from './pilotLight';

/** Metres from a lamp's post to under its head, along its front (kits.ts: every lamp's arm is about this long). */
export const LAMP_ARM = 2.1;
/** Metres a pool lies over the lamp's own ground: over the road's lower face too, a kerb's height. */
const LIFT = 0.03;
/** Metres a pool stops short of a building's wall: its depth pull would carry a flush edge onto the sill. */
const CLEAR = 0.08;
/** Metres a side of the squares the buildings are sorted into. */
const CELL = 50;
/** Metres from a lamp's foot up to its head (build.ts lampHeadGeometry; the packs' stand as tall). */
const LAMP_HEAD = 6.9;
/** Metres under a pool a body may stand and still be in its light: a kerb's height and some, never the tunnel below. */
const UNDER = 0.5;
/** A pool smaller than this (m), cut short by a terrace's edge, is not drawn. */
const LEAST = 2;

export interface Pool {
	readonly lamp: Placement;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly radius: number;
	/** Its square less the buildings standing in it and the street's openings: what is drawn, so no light shows on a floor indoors or in the air. */
	readonly pieces: readonly Rect[];
}

/** Where each lamp's light falls: under its head, short of any terrace's edge it would hang over, and outside every building. */
export function lampPools(layout: CityLayout, lamps: readonly Placement[], radius: number): Pool[] {
	const out: Pool[] = [];
	// Where the street is open to what is below (core/city/ground streetPlateOf): no ground to light.
	const openings = [
		...(layout.tunnel ? mouthFootprints(layout.tunnel) : []),
		...spacyOpening(layout)
	];
	// The buildings' parts by the CELL squares they stand in, so a lamp asks only its own neighbours.
	const cells = new Map<string, CityLayout['buildings'][number]['parts'][number][]>();
	const cell = (v: number) => Math.floor(v / CELL);
	for (const b of layout.buildings)
		for (const p of b.parts)
			for (let i = cell(p.x0 - radius); i <= cell(p.x1 + radius); i++)
				for (let j = cell(p.z0 - radius); j <= cell(p.z1 + radius); j++) {
					const key = `${i}:${j}`;
					const list = cells.get(key);
					if (list) list.push(p);
					else cells.set(key, [p]);
				}
	for (const lamp of lamps) {
		// Its head's side: a pack's lamp baked facing backwards is turned by its frontYaw (#1155).
		const yaw = lamp.yaw - frontYaw(lamp.item);
		const x = lamp.x + Math.sin(yaw) * LAMP_ARM * lamp.scale;
		const z = lamp.z + Math.cos(yaw) * LAMP_ARM * lamp.scale;
		// The ground under its head: a lamp on a terrace's edge may light the road below.
		const level = groundAt(layout, x, z);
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
		if (r < LEAST) continue;
		const y = lamp.y + level - groundAt(layout, lamp.x, lamp.z) + LIFT;
		const square = { x0: x - r, x1: x + r, z0: z - r, z1: z + r };
		const inside = (cells.get(`${cell(x)}:${cell(z)}`) ?? []).filter(
			(p) =>
				p.y0 < y + 1 &&
				p.y1 > y &&
				p.x0 < square.x1 &&
				p.x1 > square.x0 &&
				p.z0 < square.z1 &&
				p.z1 > square.z0
		);
		const pieces = minusRects(
			[square],
			[...inside, ...(level === 0 ? openings : [])].map((p) => ({
				x0: p.x0 - CLEAR,
				x1: p.x1 + CLEAR,
				z0: p.z0 - CLEAR,
				z1: p.z1 + CLEAR
			}))
		);
		if (pieces.length) out.push({ lamp, x, y, z, radius: r, pieces });
	}
	return out;
}

/**
 * The lamp over a body whose feet are at (x, y, z), if its light reaches them
 * (#3016): within its pool and a stride of it, on its ground or over it, and
 * not where the pool is cut away: indoors, or over the street's openings.
 */
export function lampOver(p: Pool, x: number, y: number, z: number): LampOver | null {
	const reach = Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
	const tall = LAMP_HEAD * p.lamp.scale;
	if (reach > p.radius + 1 || y < p.y - UNDER || y > p.y + tall) return null;
	if (reach <= p.radius && !p.pieces.some((c) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1))
		return null;
	return { x: p.x, y: p.y + tall, z: p.z, slope: p.radius / tall };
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
	// Each pool's first vertex, then the end: four to a piece.
	const from = [0];
	for (const p of pools) {
		for (const c of p.pieces) {
			const o = positions.length / 3;
			for (const [x, z] of [
				[c.x0, c.z0],
				[c.x1, c.z0],
				[c.x1, c.z1],
				[c.x0, c.z1]
			] as const) {
				positions.push(x, p.y, z);
				uvs.push((x - p.x) / p.radius, (z - p.z) / p.radius);
			}
			indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
		}
		from.push(positions.length / 3);
	}
	const on = new Float32Array(positions.length / 3).fill(1);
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
	// The pilots under them take the light too (#3016).
	const release = setLampsOver(scene, (x, y, z) => {
		const over: LampOver[] = [];
		pools.forEach((p, i) => {
			if (on[from[i]!] === 0) return;
			const l = lampOver(p, x, y, z);
			if (l) over.push(l);
		});
		const far = (l: LampOver) => (l.x - x) ** 2 + (l.z - z) ** 2;
		return over.sort((a, b) => far(a) - far(b));
	});

	return {
		mesh,
		count: pools.length,
		update() {
			let changed = false;
			pools.forEach((p, i) => {
				const now = lit(p.lamp) ? 1 : 0;
				if (on[from[i]!] === now) return;
				on.fill(now, from[i]!, from[i + 1]!);
				changed = true;
			});
			if (changed) mesh.getVertexBuffer('on')?.update(on);
		},
		dispose() {
			release();
			scene.onBeforeRenderObservable.remove(follow);
			mesh.dispose();
			mat.dispose();
		}
	};
}
