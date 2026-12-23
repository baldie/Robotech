// Pre-built buildings sit on the pavement (#1500): every prefab kind's own
// ground floor is level with the paving its lot stands on, never under it, so
// the pilot walks in from the pavement with no step down; and where the model
// draws that floor, the paving is drawn open under it, so the two never share a
// plane (#1515). Every kind, sealed and walk-in, on a real city's lot; its
// floor's height read from the baked model itself, as the game draws it.
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { drawnGroundSlabs, groundTop, KERB } from './ground';
import { bakedGlb } from './kitMeshes.checks';
import { OPEN_PREFAB_IDS, type KitId } from './kits';
import { OPEN_PREFABS, PREFABS, placeRect, prefabKit, prefabOf, type Prefab } from './prefabs';
import { KINDS, near, seated, atOf, lowFaces } from './prefabSeat.checks';

describe("every prefab's ground floor is level with the pavement (#1500)", () => {
	for (const [kind, open] of [
		...KINDS.map((k) => [k, false] as const),
		...OPEN_PREFAB_IDS.map((k) => [k, true] as const)
	])
		it(`${kind}${open ? ' (walk-in)' : ''}: its floor's top on the paving's, within 2 cm`, () => {
			const { b, layout } = seated(kind, open);
			const p = prefabOf(b.prefab!);
			// The pavement before its front, 1 m out from its footprint, in the middle.
			const at = atOf(b);
			const out = at((p.foot.x0 + p.foot.x1) / 2, p.foot.z1 + 1);
			const pavement = groundTop(layout, out.x, out.z);
			expect(pavement).toBeCloseTo(KERB, 3);
			// Its model's ground floor at the street (or its walls' foot, where it draws none).
			const floor = b.prefab!.y + (p.floor?.top ?? 0);
			expect(
				Math.abs(floor - pavement),
				`${kind}: floor ${floor}, pavement ${pavement}`
			).toBeLessThan(near);
			// Its parts go with its model: none starts under its seat.
			for (const q of b.parts) expect(q.y0).toBeGreaterThanOrEqual(b.prefab!.y - 1e-9);
		});

	it('the paving is drawn open under each floor a model draws, and stood on whole', () => {
		for (const kind of KINDS) {
			const { b, layout } = seated(kind);
			const p = prefabOf(b.prefab!);
			if (!p.floor) {
				expect(b.prefab!.floor).toBeUndefined();
				continue;
			}
			const r = b.prefab!.floor!;
			expect(r).toEqual(placeRect(p.floor.rect, b.prefab!.x, b.prefab!.z, b.prefab!.yaw));
			// No paving drawn over it: never two floors in one plane (#1515).
			const inner = { x0: r.x0 + 0.01, x1: r.x1 - 0.01, z0: r.z0 + 0.01, z1: r.z1 - 0.01 };
			const over = drawnGroundSlabs(layout).filter(
				(g) =>
					g.kind === 'paving' &&
					g.x0 < inner.x1 &&
					g.x1 > inner.x0 &&
					g.z0 < inner.z1 &&
					g.z1 > inner.z0 &&
					// A cut slab's bounds may reach round it: its own polygon must not.
					(!g.poly ||
						g.poly.some(([x, z]) => x > inner.x0 && x < inner.x1 && z > inner.z0 && z < inner.z1))
			);
			expect(over, kind).toEqual([]);
			// What the pilot stands on there is the floor's top: the paving whole.
			const mid = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
			expect(groundTop(layout, mid.x, mid.z)).toBeCloseTo(b.prefab!.y + p.floor.top, 3);
		}
	});
});

describe("each prefab's floor is the baked model's (#1500)", () => {
	const docs = new Map<KitId, Document>();
	beforeAll(async () => {
		await MeshoptDecoder.ready;
		const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
			'draco3d.decoder': await draco3d.createDecoderModule(),
			'meshopt.decoder': MeshoptDecoder
		});
		for (const kit of ['prefabs', 'openprefabs', 'towers'] as const)
			docs.set(kit, await io.readBinary(await bakedGlb(kit)));
	}, 60_000);

	const cases: [string, KitId, Prefab][] = [
		...KINDS.map((k): [string, KitId, Prefab] => [k, prefabKit(k), PREFABS[k]]),
		...OPEN_PREFAB_IDS.map((k): [string, KitId, Prefab] => [k, 'openprefabs', OPEN_PREFABS[k]])
	];
	for (const [kind, kit, p] of cases)
		it(`${kit}/${kind}: ${p.floor ? `its floor's top at ${p.floor.top} m` : 'no floor at the street'}`, () => {
			const scale = p.enter?.scale ?? 1;
			const doc = docs.get(kit)!;
			if (p.floor) {
				// The floor's top covers its rect (most of it: walls stand on its edge)...
				const r = p.floor.rect;
				const on = lowFaces(doc, kind, scale, r).get(Math.round(p.floor.top * 100)) ?? 0;
				expect(on).toBeGreaterThan(0.9 * (r.x1 - r.x0) * (r.z1 - r.z0));
				// ...and nothing in it stands over it under 0.3 m but its road lines and a ramp's foot.
				for (const [cm, area] of lowFaces(doc, kind, scale, r))
					if (cm > Math.round(p.floor.top * 100) + 1) expect(area, `${cm} cm`).toBeLessThan(2);
			} else {
				// No floor drawn at the street: under 0.3 m, a door's step at most.
				const all = [...lowFaces(doc, kind, scale).values()].reduce((a, s) => a + s, 0);
				expect(all).toBeLessThan(2);
			}
		});
});
