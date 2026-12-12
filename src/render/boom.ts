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
import { SMOKE_LOOK } from './smoke';
import { WORLD_GROUP } from './groups';

/** Taste call (colour-lighting): a guess, not yet seen by David. The cooled smoke is SMOKE_LOOK's. */
export const BOOM_LOOK = {
	/** The white-hot centre, the fire's lit side, its shaded side, its outline. */
	core: [1, 0.96, 0.72],
	fire: [1, 0.62, 0.18],
	fireShade: [0.9, 0.3, 0.1],
	fireInk: [0.42, 0.1, 0.08]
} as const;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 corner;
attribute vec3 params;
attribute vec4 color;
uniform mat4 viewProjection;
uniform mat4 view;
varying vec4 vColor;
varying vec2 vCorner;
varying float vSeed;
varying float vHeat;
void main(void) {
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	vec3 p = position + (right * corner.x + up * corner.y) * params.x;
	vColor = color;
	vCorner = corner;
	vSeed = params.y;
	vHeat = params.z;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;
const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 shade;
uniform vec3 ink;
uniform vec3 core;
uniform vec3 fire;
uniform vec3 fireShade;
uniform vec3 fireInk;
varying vec4 vColor;
varying vec2 vCorner;
varying float vSeed;
varying float vHeat;
void main(void) {
	float a = atan(vCorner.y, vCorner.x);
	float edge = 0.82 + 0.1 * sin(a * 3.0 + vSeed) + 0.07 * sin(a * 5.0 + vSeed * 2.3);
	float r = length(vCorner);
	if (vColor.a <= 0.003 || r > edge) discard;
	// Hot to cold in two flat steps, like the cels: fire, then smoke.
	float hot = smoothstep(0.18, 0.3, vHeat);
	vec3 c = mix(vColor.rgb, fire, hot);
	vec3 s = mix(shade, fireShade, hot);
	if (dot(vCorner, vec2(0.45, -0.75)) > 0.3) c = mix(c, s, 0.85);
	// The white-hot centre, shrinking as it cools.
	float coreR = edge * 0.75 * smoothstep(0.45, 1.0, vHeat);
	float coreEdge = coreR * (0.9 + 0.1 * sin(a * 4.0 + vSeed * 1.7));
	if (r < coreEdge) c = core;
	if (r > edge - 0.13) c = mix(ink, fireInk, hot);
	gl_FragColor = vec4(c, vColor.a);
}`;
Effect.ShadersStore['bigBoomVertexShader'] = VERTEX;
Effect.ShadersStore['bigBoomFragmentShader'] = FRAGMENT;

export interface BoomView {
	readonly mesh: Mesh;
	/** Puffs drawn last frame. */
	readonly drawn: number;
	/** Every frame: draw the live booms at `now` (their clock, ms), seen from `eye`. */
	frame(now: number, eye: { x: number; y: number; z: number }): void;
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

export function createBoomView(scene: Scene, booms: Booms): BoomView {
	const { tuning } = booms;
	const per = boomPuffs(tuning);
	const n = tuning.capacity * per;
	const positions = new Float32Array(n * 4 * 3);
	const corners = new Float32Array(n * 4 * 2);
	const params = new Float32Array(n * 4 * 3);
	const colors = new Float32Array(n * 4 * 4);
	const indices = new Uint16Array(n * 6);
	for (let i = 0; i < n; i++) {
		corners.set(CORNERS, i * 8);
		const v = i * 4;
		indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
	}
	const material = new ShaderMaterial('big boom', scene, 'bigBoom', {
		attributes: ['position', 'corner', 'params', 'color'],
		uniforms: ['viewProjection', 'view', 'shade', 'ink', 'core', 'fire', 'fireShade', 'fireInk'],
		needAlphaBlending: true
	});
	material.alphaMode = Constants.ALPHA_COMBINE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	const c3 = (c: readonly number[]) => new Color3(c[0], c[1], c[2]);
	material.setColor3('shade', c3(SMOKE_LOOK.shade));
	material.setColor3('ink', c3(SMOKE_LOOK.ink));
	material.setColor3('core', c3(BOOM_LOOK.core));
	material.setColor3('fire', c3(BOOM_LOOK.fire));
	material.setColor3('fireShade', c3(BOOM_LOOK.fireShade));
	material.setColor3('fireInk', c3(BOOM_LOOK.fireInk));
	const mesh = new Mesh('big boom', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setVerticesData('corner', corners, false, 2);
	mesh.setVerticesData('params', params, true, 3);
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
	const depth = new Float64Array(n);
	const order = new Uint16Array(n);
	let shown = 0;

	return {
		mesh,
		get drawn() {
			return shown;
		},
		frame(now, eye) {
			const alive = liveBooms(booms, now);
			let count = 0;
			for (let k = 0; k < alive; k++) {
				const d = boomSlot(booms, k) * BOOM_FIELDS;
				const bx = booms.data[d]!;
				const by = booms.data[d + 1]!;
				const bz = booms.data[d + 2]!;
				const age = now - booms.data[d + 3]!;
				const seed = booms.data[d + 4]!;
				for (let i = 0; i < per; i++) {
					const p = puffs[count]!;
					if (!boomPuff(tuning, seed, i, age, p)) continue;
					p.x += bx;
					p.y += by;
					p.z += bz;
					depth[count] = (p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2;
					order[count] = count;
					count++;
				}
			}
			if (count === 0) {
				if (shown > 0) {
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
					params.fill(0, o * 3, (o + 4) * 3);
					continue;
				}
				const p = puffs[order[k]!]!;
				const alpha =
					p.alpha * (p.heat > 0.25 ? 1 : SMOKE_LOOK.alpha) * nearFade(depth[order[k]!]!, p.radius);
				for (let v = 0; v < 4; v++) {
					positions[(o + v) * 3] = p.x;
					positions[(o + v) * 3 + 1] = p.y;
					positions[(o + v) * 3 + 2] = p.z;
					params[(o + v) * 3] = p.radius;
					params[(o + v) * 3 + 1] = p.seed;
					params[(o + v) * 3 + 2] = p.heat;
					const c = (o + v) * 4;
					colors[c] = lit[0] + (aged[0] - lit[0]) * p.age;
					colors[c + 1] = lit[1] + (aged[1] - lit[1]) * p.age;
					colors[c + 2] = lit[2] + (aged[2] - lit[2]) * p.age;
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
