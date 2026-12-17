// The parked Destroids stand with their soles flat on the hall's floor (#1648).
// David, from play: "the destructoids' feet should be flat against the floor".
// The kit's legs keep the strike's baked stance, each sole tilted a few
// degrees and hovering up to half a metre. This reads the committed kit the
// game draws (public/assets/kits/destroid, x mirrored as render/city/kitView
// mirrors it), places each leg as the hangar places it, and checks that the
// sole lies on the floor: nothing below it, its faces flat and down on it.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../tools/assets/draco3dgltf.d.ts" />
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ItemRef } from '../../core/city/kits';
import type { Placement } from '../../core/city/dressing';
import { cityLayout } from '../../core/city/simCity';
import type { SpacyHangar } from '../../core/city/spacyHangar';
import { placementMatrix } from './kitFrame';
import { hallCasters } from './spacyHangarView';

const KIT = resolve(
	fileURLToPath(import.meta.url),
	'../../../../public/assets/kits/destroid/scene.glb'
);

type P3 = [number, number, number];
/** Faceted in the model, its sole is flat to this (m) at best on a 22.5 m Destroid (12 cm). */
const SOLE_FLAT = 0.15;
/** Its lowest point this close to the floor (m): none below, none hovering. */
const TOUCH = 0.02;
/** A face of the sole reaches this close to the lowest point (m). */
const CONTACT = 0.05;
/** Each item's triangles, in the game's frame (x mirrored, wound as drawn). */
async function kitTriangles(): Promise<Map<string, P3[]>> {
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
	const doc = await io.readBinary(new Uint8Array(await readFile(KIT)));
	const out = new Map<string, P3[]>();
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh) continue;
		const tris: P3[] = [];
		for (const prim of mesh.listPrimitives()) {
			const pos = prim.getAttribute('POSITION')!;
			const idx = prim.getIndices();
			const n = idx ? idx.getCount() : pos.getCount();
			for (let k = 0; k < n; k++) {
				const [x, y, z] = pos.getElement(idx ? idx.getScalar(k) : k, []) as number[];
				tris.push([-x!, y!, z!]);
			}
		}
		out.set(`destroid/${node.getName()}`, tris);
	}
	return out;
}

/** The kit's points placed as `p` places them. */
function placed(points: readonly P3[], p: Placement): P3[] {
	const m = new Float32Array(16);
	placementMatrix(m, 0, p);
	return points.map(([x, y, z]) => [
		x * m[0]! + y * m[4]! + z * m[8]! + m[12]!,
		x * m[1]! + y * m[5]! + z * m[9]! + m[13]!,
		x * m[2]! + y * m[6]! + z * m[10]! + m[14]!
	]);
}

/** The sole as placed: the faces turned straight down at the foot of the leg's lowest point, their area and points. */
function sole(tris: readonly P3[], lowest: number): { area: number; points: P3[] } {
	let area = 0;
	const points: P3[] = [];
	for (let k = 0; k + 2 < tris.length; k += 3) {
		const [a, b, c] = [tris[k]!, tris[k + 1]!, tris[k + 2]!];
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		const n = [
			u[1]! * v[2]! - u[2]! * v[1]!,
			u[2]! * v[0]! - u[0]! * v[2]!,
			u[0]! * v[1]! - u[1]! * v[0]!
		];
		const l = Math.hypot(n[0]!, n[1]!, n[2]!);
		if (l < 1e-9 || Math.min(a[1], b[1], c[1]) > lowest + CONTACT) continue;
		// Mirrored, the drawn winding flips: down is +y in this cross product.
		if (n[1]! / l < 0.985) continue;
		area += l / 2;
		points.push(a, b, c);
	}
	return { area, points };
}

const LEGS = ['destroid/legA', 'destroid/legB'] as ItemRef[];

describe("the hangar's parked Destroids stand flat on the floor (#1648)", () => {
	let kit = new Map<string, P3[]>();
	beforeAll(async () => {
		kit = await kitTriangles();
	});

	for (const seed of [1, 9])
		it(`city ${seed}: both soles lie on the hall's floor, none below it, none hovering`, () => {
			const h = cityLayout('?unhangar=on', seed).spacyHangars?.[0] as SpacyHangar;
			const casters = hallCasters(h);
			for (const [i, d] of h.destroids.entries())
				for (const item of LEGS) {
					const p = casters.filter((c) => c.item === item)[i]!;
					expect(Math.hypot(p.x - d.x, p.z - d.z), `${item} stays under its Destroid`).toBeLessThan(
						2
					);
					const tris = placed(kit.get(item)!, p);
					const lowest = Math.min(...tris.map((t) => t[1]));
					expect(lowest - h.floor, `${item} ${i}: its lowest point on the floor`).toBeGreaterThan(
						-TOUCH
					);
					expect(lowest - h.floor, `${item} ${i}: its lowest point on the floor`).toBeLessThan(
						TOUCH
					);
					const s = sole(tris, lowest);
					// Both pads, heel and toe, turned straight down.
					expect(s.area, `${item} ${i}: its sole faces the floor`).toBeGreaterThan(20);
					const top = Math.max(...s.points.map((q) => q[1]));
					expect(top - h.floor, `${item} ${i}: its whole sole on the floor`).toBeLessThan(
						SOLE_FLAT
					);
				}
		});

	it('the body rides on the legs: each hip within half a metre of where it was on the body', () => {
		const h = cityLayout('?unhangar=on', 1).spacyHangars?.[0] as SpacyHangar;
		const casters = hallCasters(h);
		const body = casters.find((c) => c.item === 'destroid/body')!;
		const bodyKit = kit.get('destroid/body')!;
		for (const item of LEGS) {
			const leg = casters.find((c) => c.item === item)!;
			const pts = kit.get(item)!;
			// The hip: the leg's top in its own frame, on the body as baked.
			const topY = Math.max(...pts.map((q) => q[1]));
			const hip = pts.filter((q) => q[1] > topY - 0.5);
			const mean: P3 = [0, 1, 2].map((j) => hip.reduce((n, q) => n + q[j]!, 0) / hip.length) as P3;
			const [onLeg] = placed([mean], leg);
			const [onBody] = placed([mean], body);
			expect(
				Math.hypot(onLeg![0] - onBody![0], onLeg![1] - onBody![1], onLeg![2] - onBody![2]),
				item
			).toBeLessThan(0.5);
		}
		expect(bodyKit.length).toBeGreaterThan(0);
	});
});
