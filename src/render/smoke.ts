// The wounded intruder's smoke (#390), drawn in the city's pastel, inked look
// (#242): flat cel puffs, cream on the lit side, lilac-grey in shadow, an ink
// outline and a lumpy edge, billowing and fading. One mesh, one draw call, the
// quads facing the eye in the vertex shader; its buffers are allocated once and
// rewritten in place while there is smoke, and the mesh is off otherwise.
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import {
	PUFF_FIELDS,
	livePuffs,
	puffAge,
	puffAlpha,
	puffRadius,
	puffSlot,
	type Puffs
} from '../core/smoke/puffs';
import { CEL_PUFF_GLSL, CEL_UNIFORMS, setCelFire } from './celPuff';
import { WORLD_GROUP } from './groups';

/** Taste call (colour-lighting): a guess, not yet seen by David. */
export const SMOKE_LOOK = {
	lit: [0.99, 0.97, 0.92],
	shade: [0.78, 0.75, 0.86],
	aged: [0.62, 0.62, 0.7],
	ink: [0.3, 0.27, 0.4],
	/** Opacity of a fresh puff. */
	alpha: 0.95
} as const;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 corner;
attribute vec2 params;
attribute vec4 color;
uniform mat4 viewProjection;
uniform mat4 view;
varying vec4 vColor;
varying vec2 vCorner;
varying float vSeed;
void main(void) {
	vec3 right = vec3(view[0][0], view[1][0], view[2][0]);
	vec3 up = vec3(view[0][1], view[1][1], view[2][1]);
	vec3 p = position + (right * corner.x + up * corner.y) * params.x;
	vColor = color;
	vCorner = corner;
	vSeed = params.y;
	gl_Position = viewProjection * vec4(p, 1.0);
}`;
const FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 shade;
uniform vec3 ink;
varying vec4 vColor;
varying vec2 vCorner;
varying float vSeed;
${CEL_PUFF_GLSL}
void main(void) {
	float edge = celEdge(vCorner, vSeed);
	if (vColor.a <= 0.003 || length(vCorner) > edge) discard;
	bool shaded = dot(vCorner, vec2(0.45, -0.75)) > 0.3;
	gl_FragColor = vec4(celPuff(vCorner, edge, vSeed, 0.0, shaded, vColor.rgb, shade, ink, 1.0, 0.13), vColor.a);
}`;
Effect.ShadersStore['woundedSmokeVertexShader'] = VERTEX;
Effect.ShadersStore['woundedSmokeFragmentShader'] = FRAGMENT;

export interface SmokeView {
	/** Every frame: draw the live puffs of `puffs` at `now` (its clock, ms). */
	frame(now: number): void;
}

const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1] as const;

export function createSmokeView(scene: Scene, puffs: Puffs): SmokeView {
	const n = puffs.tuning.capacity;
	const positions = new Float32Array(n * 4 * 3);
	const corners = new Float32Array(n * 4 * 2);
	const params = new Float32Array(n * 4 * 2);
	const colors = new Float32Array(n * 4 * 4);
	const indices = new Uint16Array(n * 6);
	for (let i = 0; i < n; i++) {
		corners.set(CORNERS, i * 8);
		const v = i * 4;
		indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
	}
	const material = new ShaderMaterial('wounded smoke', scene, 'woundedSmoke', {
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
	const mesh = new Mesh('wounded smoke', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setVerticesData('corner', corners, false, 2);
	mesh.setVerticesData('params', params, true, 2);
	mesh.setVerticesData(VertexBuffer.ColorKind, colors, true, 4);
	mesh.setIndices(indices);
	mesh.material = material;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	const { lit, aged } = SMOKE_LOOK;
	const { tuning } = puffs;
	let shown = 0;

	return {
		frame(now) {
			const alive = livePuffs(puffs, now);
			if (alive === 0) {
				if (shown > 0) {
					mesh.setEnabled(false);
					shown = 0;
				}
				return;
			}
			if (shown === 0) mesh.setEnabled(true);
			for (let k = 0; k < n; k++) {
				const o = k * 4;
				if (k >= alive) {
					// Idle: collapse to nothing.
					colors.fill(0, o * 4, (o + 4) * 4);
					params.fill(0, o * 2, (o + 4) * 2);
					continue;
				}
				const d = puffSlot(puffs, k) * PUFF_FIELDS;
				const ageMs = now - puffs.data[d + 3]!;
				const a = puffAge(tuning, ageMs);
				const x = puffs.data[d]!;
				const y = puffs.data[d + 1]! + (tuning.rise * ageMs) / 1000;
				const z = puffs.data[d + 2]!;
				const r = puffRadius(tuning, a);
				const alpha = SMOKE_LOOK.alpha * puffAlpha(a);
				for (let v = 0; v < 4; v++) {
					positions[(o + v) * 3] = x;
					positions[(o + v) * 3 + 1] = y;
					positions[(o + v) * 3 + 2] = z;
					params[(o + v) * 2] = r;
					params[(o + v) * 2 + 1] = puffs.data[d + 4]!;
					const c = (o + v) * 4;
					colors[c] = lit[0] + (aged[0] - lit[0]) * a;
					colors[c + 1] = lit[1] + (aged[1] - lit[1]) * a;
					colors[c + 2] = lit[2] + (aged[2] - lit[2]) * a;
					colors[c + 3] = alpha;
				}
			}
			shown = alive;
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions, false, false);
			mesh.updateVerticesData('params', params, false, false);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors, false, false);
		}
	};
}
