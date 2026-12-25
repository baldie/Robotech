// The intruder's death explosion (#797), drawn in the wounded intruder's cel
// smoke look (render/smoke, #390): flat puffs, a lit side and a shaded one, an
// ink outline and a lumpy edge. Hot, a puff is the kill's fire colours (gun.ts
// killCore and killRim) with a white-hot centre; as it cools it takes the
// smoke's cream and lilac-grey, then ages to grey and thins.
//
// One mesh, one draw call, the quads facing the eye in the vertex shader; its
// buffers are allocated once and rewritten in place while a boom is up, and the
// mesh is off otherwise. The puffs are sorted far to near each frame (a few
// dozen), so the flat cels lay over each other the right way round.
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import {
	BOOM_FIELDS,
	boomPuff,
	boomPuffs,
	boomSlot,
	createBoomPuff,
	liveBooms,
	type Booms
} from '../core/boom/boom';
import { CEL_PUFF_GLSL, CEL_UNIFORMS, setCelFire } from './celPuff';
import { SMOKE_LOOK } from './smoke';
import { WORLD_GROUP } from './groups';
import { bendPuff, wispPuff, WISPS, type AirRush } from '../core/waves/airRush';

export { BOOM_LOOK } from './celPuff';

/**
 * A dusty boom's smoke (#1303): a building coming down throws up plaster and
 * concrete, warm grey, not the fire's cream. Taste call (colour-lighting): a
 * guess, not yet seen by David.
 */
export const BOOM_DUST = [0.82, 0.77, 0.7] as const;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 corner;
attribute vec4 params;
attribute vec4 color;
uniform mat4 viewProjection;
uniform mat4 view;
varying vec4 vColor;
varying vec2 vCorner;
varying float vSeed;
varying float vHeat;
varying float vInk;
void main(void) {
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	vec3 p = position + (right * corner.x + up * corner.y) * params.x;
	vColor = color;
	vCorner = corner;
	vSeed = params.y;
	vHeat = params.z;
	vInk = params.w;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;
const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 shade;
uniform vec3 ink;
varying vec4 vColor;
varying vec2 vCorner;
varying float vSeed;
varying float vHeat;
varying float vInk;
${CEL_PUFF_GLSL}
void main(void) {
	float edge = celEdge(vCorner, vSeed);
	if (vColor.a <= 0.003 || length(vCorner) > edge) discard;
	bool shaded = dot(vCorner, vec2(0.45, -0.75)) > 0.3;
	gl_FragColor = vec4(celPuff(vCorner, edge, vSeed, vHeat, shaded, vColor.rgb, shade, ink, 1.0, vInk), vColor.a);
}`;
Effect.ShadersStore['bigBoomVertexShader'] = VERTEX;
Effect.ShadersStore['bigBoomFragmentShader'] = FRAGMENT;

export interface BoomView {
	readonly mesh: Mesh;
	/** Puffs drawn last frame. */
	readonly drawn: number;
	/**
	 * Every frame: draw the live booms at `now` (their clock, ms), seen from
	 * `eye`; with a raid's `rush` of air (#2583), those by its hole dragged out through it.
	 */
	frame(now: number, eye: { x: number; y: number; z: number }, rush?: AirRush | null): void;
}

const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1] as const;

/**
 * A puff fades as the eye comes into it: gone at its own radius, whole at
 * NEAR_FADE radii, so flying through the cloud never fills the screen with ink.
 * `d2` is the squared distance to the eye.
 */
export const NEAR_FADE = 2.5;
export function nearFade(d2: number, radius: number): number {
	const d = Math.sqrt(d2);
	return Math.min(1, Math.max(0, (d - radius) / ((NEAR_FADE - 1) * radius)));
}

/**
 * A boom's outline, as a share of its puffs' radius: the intruder's 0.13, thinner
 * on a bigger boom's bigger puffs and on dust, so a building's cloud is not
 * drawn in ropes (#1303).
 */
export function boomInk(size: number, dust: number): number {
	return (0.13 * (1 - 0.45 * dust)) / Math.sqrt(Math.max(1, size));
}

const smoothstep = (a: number, b: number, x: number) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/**
 * `wisps`: how many puffs of a raid's last smoke (#2776, core/waves/airRush
 * `wispPuffs`) this view also draws, only in slots of its pool no boom is
 * using, so its most triangles stay what they were.
 */
export function createBoomView(scene: Scene, booms: Booms, wisps = 0): BoomView {
	const { tuning } = booms;
	const per = boomPuffs(tuning);
	const n = tuning.capacity * per;
	const positions = new Float32Array(n * 4 * 3);
	const corners = new Float32Array(n * 4 * 2);
	const params = new Float32Array(n * 4 * 4);
	const colors = new Float32Array(n * 4 * 4);
	const indices = new Uint16Array(n * 6);
	for (let i = 0; i < n; i++) {
		corners.set(CORNERS, i * 8);
		const v = i * 4;
		indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
	}
	const material = new ShaderMaterial('big boom', scene, 'bigBoom', {
		attributes: ['position', 'corner', 'params', 'color'],
		uniforms: ['viewProjection', 'view', 'shade', 'ink', ...CEL_UNIFORMS],
		needAlphaBlending: true
	});
	material.alphaMode = Constants.ALPHA_COMBINE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	const c3 = (c: readonly number[]) => new Color3(c[0], c[1], c[2]);
	material.setColor3('shade', c3(SMOKE_LOOK.shade));
	material.setColor3('ink', c3(SMOKE_LOOK.ink));
	setCelFire(material);
	const mesh = new Mesh('big boom', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setVerticesData('corner', corners, false, 2);
	mesh.setVerticesData('params', params, true, 4);
	mesh.setVerticesData(VertexBuffer.ColorKind, colors, true, 4);
	mesh.setIndices(indices);
	mesh.material = material;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	const { lit, aged } = SMOKE_LOOK;
	// Every showing puff this frame, then the far-to-near order they are written in.
	const puffs = Array.from({ length: n }, createBoomPuff);
	/** Each showing puff's boom's dust share, and its outline's share of its radius. */
	const dusts = new Float32Array(n);
	const inks = new Float32Array(n);
	const depth = new Float64Array(n);
	const order = new Uint16Array(n);
	let shown = 0;

	return {
		mesh,
		get drawn() {
			return shown;
		},
		frame(now, eye, rush = null) {
			const alive = liveBooms(booms, now);
			let count = 0;
			for (let k = 0; k < alive; k++) {
				const d = boomSlot(booms, k) * BOOM_FIELDS;
				const bx = booms.data[d]!;
				const by = booms.data[d + 1]!;
				const bz = booms.data[d + 2]!;
				const born = booms.data[d + 3]!;
				const age = now - born;
				const seed = booms.data[d + 4]!;
				const size = booms.data[d + 5]!;
				const dust = booms.data[d + 6]!;
				for (let i = 0; i < per; i++) {
					const p = puffs[count]!;
					if (!boomPuff(tuning, seed, i, age, p, size)) continue;
					// Dust: barely any fire, and the smoke is plaster grey.
					p.heat *= 1 - 0.85 * dust;
					dusts[count] = dust;
					inks[count] = boomInk(size, dust);
					p.x += bx;
					p.y += by;
					p.z += bz;
					if (rush) bendPuff(rush, now, born, { x: bx, y: by, z: bz }, p);
					depth[count] = (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
					order[count] = count;
					count++;
				}
			}
			for (let i = 0; rush && i < wisps && count < n; i++) {
				const p = puffs[count]!;
				if (!wispPuff(rush, wisps, i, now, p)) continue;
				dusts[count] = 0;
				inks[count] = boomInk(1, 0) * WISPS.ink;
				depth[count] = (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
				order[count] = count;
				count++;
			}
			if (count === 0) {
				if (shown > 0) {
					// Wipe the last frame's puffs, or the next boom's idle loop stops short of them (#3103).
					colors.fill(0, 0, shown * 16);
					params.fill(0, 0, shown * 16);
					mesh.updateVerticesData('params', params, false, false);
					mesh.updateVerticesData(VertexBuffer.ColorKind, colors, false, false);
					mesh.setEnabled(false);
					shown = 0;
				}
				return;
			}
			if (shown === 0) mesh.setEnabled(true);
			// Far to near: an insertion sort, the list is short and mostly in order frame to frame.
			for (let a = 1; a < count; a++) {
				const o = order[a]!;
				const dd = depth[o]!;
				let b = a - 1;
				while (b >= 0 && depth[order[b]!]! < dd) {
					order[b + 1] = order[b]!;
					b--;
				}
				order[b + 1] = o;
			}
			for (let k = 0; k < n; k++) {
				const o = k * 4;
				if (k >= count) {
					// Idle: collapse to nothing.
					if (k >= shown) break;
					colors.fill(0, o * 4, (o + 4) * 4);
					params.fill(0, o * 4, (o + 4) * 4);
					continue;
				}
				const p = puffs[order[k]!]!;
				const dust = dusts[order[k]!]!;
				// Dust stays solid until late in its fade: a see-through cel shows every outline behind it.
				const fade = p.alpha + (smoothstep(0, 0.5, p.alpha) - p.alpha) * dust;
				const alpha =
					fade * (p.heat > 0.25 ? 1 : SMOKE_LOOK.alpha) * nearFade(depth[order[k]!]!, p.radius);
				for (let v = 0; v < 4; v++) {
					positions[(o + v) * 3] = p.x;
					positions[(o + v) * 3 + 1] = p.y;
					positions[(o + v) * 3 + 2] = p.z;
					params[(o + v) * 4] = p.radius;
					params[(o + v) * 4 + 1] = p.seed;
					params[(o + v) * 4 + 2] = p.heat;
					params[(o + v) * 4 + 3] = inks[order[k]!]!;
					const c = (o + v) * 4;
					for (let ch = 0; ch < 3; ch++) {
						const smoke = lit[ch]! + (aged[ch]! - lit[ch]!) * p.age;
						colors[c + ch] = smoke + (BOOM_DUST[ch]! * (1 - 0.25 * p.age) - smoke) * dust;
					}
					colors[c + 3] = alpha;
				}
			}
			shown = count;
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions, false, false);
			mesh.updateVerticesData('params', params, false, false);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors, false, false);
		}
	};
}
