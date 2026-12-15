// The intruder's wake (#226): core/guide/trail's crumbs drawn as one glowing
// ribbon that turns its face to the eye, from the intruder back along where it
// flew, fading with each crumb's age and spreading as it fades.
//
// One mesh, one draw call, additive. Its buffers are allocated once and
// rewritten in place each frame it shows: about 260 vertices.
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import { crumbAt, crumbFade, crumbTime, liveCrumbs, type Trail } from '../../core/guide/trail';
import { WORLD_GROUP } from '../groups';

/**
 * Taste call (taste:colour-lighting): the intruder's own thruster colours
 * (core/craft, quadrono's plume), pale blue at the head cooling to its edge
 * blue, kept low: the bloom (#203) carries the glow; half-widths in metres, from the head to a fully faded crumb.
 */
export const TRAIL_LOOK = {
	head: [0.6, 0.8, 1] as const,
	tail: [0.2, 0.4, 1] as const,
	width: [0.7, 3] as const,
	/** Peak brightness: additive, so this is how much it adds. */
	strength: 0.4,
	/** Metres from the head over which it fades in, so it starts behind the thrusters. */
	lead: 14
};

export interface TrailView {
	/**
	 * Draws the trail: `head` is the intruder as drawn this frame, `eye` the
	 * camera, `now` the trail's clock. A null head hides it.
	 */
	frame(head: Vec3 | null, eye: Vec3, now: number): void;
}

export function createTrailView(scene: Scene, trail: Trail): TrailView {
	// One point for the head, then each crumb; two vertices (either side) a point.
	const points = trail.capacity + 1;
	const positions = new Float32Array(points * 2 * 3);
	const colors = new Float32Array(points * 2 * 4);
	const indices: number[] = [];
	for (let i = 0; i < points - 1; i++) {
		const a = i * 2;
		indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
	}
	const mesh = new Mesh('Intruder trail', scene);
	const data = new VertexData();
	data.positions = positions;
	data.colors = colors;
	data.indices = indices;
	data.applyToMesh(mesh, true);
	mesh.hasVertexAlpha = true;
	const material = new StandardMaterial('Intruder trail', scene);
	material.disableLighting = true;
	material.diffuseColor = Color3.Black();
	material.specularColor = Color3.Black();
	material.emissiveColor = Color3.White();
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	material.alphaMode = Constants.ALPHA_ADD;
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// Its vertices move every frame; the bounds would only ever be stale.
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.setEnabled(false);

	// The centre line, filled each frame: x, y, z, age (ms).
	const line = new Float64Array(points * 4);
	const at = { x: 0, y: 0, z: 0 };
	const tip = { x: 0, y: 0, z: 0 };
	const { head: hc, tail: tc, width, strength, lead } = TRAIL_LOOK;

	return {
		frame(head, eye, now) {
			const crumbs = head ? liveCrumbs(trail, now) : 0;
			// Grounded (#1475): no head to draw from; the wake hangs from its newest crumb and tails off.
			if (head && !trail.laying && crumbs > 0) {
				crumbAt(trail, 0, tip);
				head = tip;
			}
			if (!head || crumbs === 0) {
				if (mesh.isEnabled(false)) mesh.setEnabled(false);
				return;
			}
			if (!mesh.isEnabled(false)) mesh.setEnabled(true);
			line[0] = head.x;
			line[1] = head.y;
			line[2] = head.z;
			line[3] = 0;
			for (let k = 0; k < crumbs; k++) {
				crumbAt(trail, k, at);
				const o = (k + 1) * 4;
				line[o] = at.x;
				line[o + 1] = at.y;
				line[o + 2] = at.z;
				line[o + 3] = now - crumbTime(trail, k);
			}
			const n = crumbs + 1;
			let along = 0;
			for (let i = 0; i < points; i++) {
				const p = Math.min(i, n - 1) * 4;
				const x = line[p]!,
					y = line[p + 1]!,
					z = line[p + 2]!;
				if (i > 0 && i < n) {
					const q = (i - 1) * 4;
					along += Math.hypot(x - line[q]!, y - line[q + 1]!, z - line[q + 2]!);
				}
				// Along the line here, from the neighbours either side.
				const a = Math.max(0, Math.min(i, n - 1) - 1) * 4;
				const b = Math.min(n - 1, Math.min(i, n - 1) + 1) * 4;
				const tx = line[a]! - line[b]!,
					ty = line[a + 1]! - line[b + 1]!,
					tz = line[a + 2]! - line[b + 2]!;
				// Side = tangent x (eye - point): the ribbon faces the eye.
				const ex = eye.x - x,
					ey = eye.y - y,
					ez = eye.z - z;
				let sx = ty * ez - tz * ey,
					sy = tz * ex - tx * ez,
					sz = tx * ey - ty * ex;
				const sl = Math.hypot(sx, sy, sz);
				const fade = i < n ? crumbFade(line[p + 3]!) : 0;
				const half = width[0] + (width[1] - width[0]) * (1 - fade);
				if (sl > 1e-9) {
					sx *= half / sl;
					sy *= half / sl;
					sz *= half / sl;
				} else {
					sx = sy = sz = 0;
				}
				const v = i * 6;
				positions[v] = x - sx;
				positions[v + 1] = y - sy;
				positions[v + 2] = z - sz;
				positions[v + 3] = x + sx;
				positions[v + 4] = y + sy;
				positions[v + 5] = z + sz;
				const alpha = strength * fade * Math.min(1, along / lead);
				const c = i * 8;
				for (let s = 0; s < 2; s++) {
					const o = c + s * 4;
					colors[o] = hc[0] + (tc[0] - hc[0]) * (1 - fade);
					colors[o + 1] = hc[1] + (tc[1] - hc[1]) * (1 - fade);
					colors[o + 2] = hc[2] + (tc[2] - hc[2]) * (1 - fade);
					colors[o + 3] = alpha;
				}
			}
			mesh.updateVerticesData(VertexBuffer.PositionKind, positions, false, false);
			mesh.updateVerticesData(VertexBuffer.ColorKind, colors, false, false);
		}
	};
}
