// The standing ruins' collision boxes match their baked models (#3405): read
// off the committed, sealed `ruins` kit, every declared walk-in entrance and
// open sightline passes through zero triangles of the baked mesh, every solid
// wall line hits the baked mesh, and every collision box matches real drawn
// geometry (no invisible walls floating in open air).
import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { describe, expect, it } from 'vitest';
import { RUIN_CHECKS, RUIN_IDS, ruinPrefab } from '../../src/core/earth/ruinPlans';
import { unseal } from '../../src/core/sealed';

type V3 = readonly [number, number, number];
type Tri = readonly [V3, V3, V3];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Möller–Trumbore segment-triangle intersection (t in [0, 1]). */
function hitsTri(a: V3, b: V3, [v0, v1, v2]: Tri): boolean {
	const dir = sub(b, a);
	const e1 = sub(v1, v0);
	const e2 = sub(v2, v0);
	const h = cross(dir, e2);
	const det = dot(e1, h);
	if (Math.abs(det) < 1e-8) return false;
	const inv = 1 / det;
	const s = sub(a, v0);
	const u = dot(s, h) * inv;
	if (u < -1e-5 || u > 1 + 1e-5) return false;
	const q = cross(s, e1);
	const v = dot(dir, q) * inv;
	if (v < -1e-5 || u + v > 1 + 1e-5) return false;
	const t = dot(e2, q) * inv;
	return t >= 0 && t <= 1;
}

function hitsMesh(a: V3, b: V3, tris: readonly Tri[]): boolean {
	return tris.some((t) => hitsTri(a, b, t));
}

function triOverlapsBox([v0, v1, v2]: Tri, min: V3, max: V3): boolean {
	for (let k = 0; k < 3; k++) {
		const lo = Math.min(v0[k]!, v1[k]!, v2[k]!);
		const hi = Math.max(v0[k]!, v1[k]!, v2[k]!);
		if (hi < min[k]! || lo > max[k]!) return false;
	}
	return true;
}

describe('the standing ruins’ baked models match their collision plans (#3405)', () => {
	it('leave every walk-in doorway and open window clear, and draw solid geometry behind every solid check and part', async () => {
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule()
		});
		const blob = new Uint8Array(await readFile('public/assets/sealed/ruins/model.bin'));
		const doc = await io.readBinary(await unseal(blob, 'ruins'));
		const nodes = doc.getRoot().listNodes();

		for (const id of RUIN_IDS) {
			const node = nodes.find((n) => n.getName() === id);
			expect(node, id).toBeDefined();
			const tris: Tri[] = [];
			for (const p of node!.getMesh()!.listPrimitives()) {
				const pos = p.getAttribute('POSITION')!;
				const idx = p.getIndices()!.getArray()!;
				for (let t = 0; t < idx.length; t += 3) {
					tris.push([
						pos.getElement(idx[t]!, []) as unknown as V3,
						pos.getElement(idx[t + 1]!, []) as unknown as V3,
						pos.getElement(idx[t + 2]!, []) as unknown as V3
					]);
				}
			}
			expect(tris.length, id).toBeGreaterThan(100);

			const check = RUIN_CHECKS[id];
			// Walk-in corridor: clear across pilot height (0.5..1.7 m) and shoulder width (±0.2 m).
			const [[ax, az], [bx, bz]] = check.walkIn;
			const len = Math.hypot(bx - ax, bz - az) || 1;
			const [px, pz] = [-(bz - az) / len, (bx - ax) / len];
			for (const y of [0.5, 1.0, 1.65]) {
				for (const off of [-0.2, 0, 0.2]) {
					const from: V3 = [ax + px * off, y, az + pz * off];
					const to: V3 = [bx + px * off, y, bz + pz * off];
					expect(
						hitsMesh(from, to, tris),
						`${id}: walk-in ray at y=${y}, off=${off} hit baked mesh`
					).toBe(false);
				}
			}

			// Open sight/shot line: passes through zero triangles of the baked mesh.
			expect(
				hitsMesh(check.openLine[0], check.openLine[1], tris),
				`${id}: open sightline hit baked mesh`
			).toBe(false);

			// Solid wall/pillar line: hits real geometry of the baked mesh.
			expect(
				hitsMesh(check.solidLine[0], check.solidLine[1], tris),
				`${id}: solid wall line missed baked mesh`
			).toBe(true);

			// Every collision box in ruinPrefab(id).parts overlaps real triangles of the baked mesh.
			const pad = 0.15;
			for (const [k, part] of ruinPrefab(id).parts.entries()) {
				const min: V3 = [part.x0 - pad, part.y0 - pad, part.z0 - pad];
				const max: V3 = [part.x1 + pad, part.y1 + pad, part.z1 + pad];
				expect(
					tris.some((t) => triOverlapsBox(t, min, max)),
					`${id}: part ${k} has no drawn geometry`
				).toBe(true);
			}
		}
	});
});
