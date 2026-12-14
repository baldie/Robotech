// The boss's forearm muzzles sit on her model (#1331). Reads the committed
// Queadluun-Rau the game draws (public/assets/meltrandi, x mirrored as Babylon
// loads it: craft.ts) and checks each gun of FOE_MUZZLES, turned back out of
// the flight frame, is on its geometry, at the front end of one forearm.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { beforeAll, describe, expect, it } from 'vitest';
import { CRAFTS } from '../craft';
import { length, rotateVector, sub, type Vec3 } from '../math';
import { FOE_MUZZLES } from './muzzles';

const MODEL = resolve(
	fileURLToPath(import.meta.url),
	'../../../../public/assets/meltrandi/slice/scene.gltf'
);

/** Every vertex of the model, as Babylon loads it (node transforms applied, x mirrored). */
async function points(): Promise<Vec3[]> {
	const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(MODEL);
	const out: Vec3[] = [];
	const walk = (node: Node) => {
		const mesh = node.getMesh();
		if (mesh) {
			const m = node.getWorldMatrix();
			for (const prim of mesh.listPrimitives()) {
				const pos = prim.getAttribute('POSITION')!;
				for (let i = 0; i < pos.getCount(); i++) {
					const [x, y, z] = pos.getElement(i, []) as number[];
					const wx = m[0] * x! + m[4] * y! + m[8] * z! + m[12];
					const wy = m[1] * x! + m[5] * y! + m[9] * z! + m[13];
					const wz = m[2] * x! + m[6] * y! + m[10] * z! + m[14];
					out.push({ x: -wx, y: wy, z: wz });
				}
			}
		}
		for (const child of node.listChildren()) walk(child);
	};
	for (const scene of doc.getRoot().listScenes()) for (const n of scene.listChildren()) walk(n);
	return out;
}

/** A flight-frame point back on the model as loaded. */
const loaded = (p: Vec3): Vec3 => {
	const q = CRAFTS.queadluun.alignment;
	return rotateVector({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, p);
};

describe('the boss’s forearm muzzles are on her model (#1331)', () => {
	let model: Vec3[] = [];
	beforeAll(async () => {
		model = await points();
	});

	it('reads the whole model, upright and facing +z, feet at the bottom', () => {
		expect(model.length).toBeGreaterThan(30000);
		expect(Math.min(...model.map((p) => p.y))).toBeCloseTo(-8.4, 1);
	});

	it('each gun is on the geometry, one per forearm, at its front end', () => {
		const guns = FOE_MUZZLES.queadluun!.map(loaded);
		expect(guns).toHaveLength(2);
		for (const g of guns) {
			const near = Math.min(...model.map((p) => length(sub(p, g))));
			expect(near).toBeLessThan(0.5);
			// Its own forearm: the vertices out along that arm.
			const arm = model.filter((p) => p.x * Math.sign(g.x) > 5.5);
			const front = Math.max(...arm.map((p) => p.z));
			expect(front - g.z).toBeLessThan(0.3);
			// Out at the arm, level with the shoulders' reach, not the hips or head.
			expect(Math.abs(g.x)).toBeGreaterThan(6.5);
			expect(g.y).toBeGreaterThan(1.5);
			expect(g.y).toBeLessThan(4.5);
		}
		expect(Math.sign(guns[0]!.x)).toBe(-Math.sign(guns[1]!.x));
	});
});
