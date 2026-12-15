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
import { defaultGrazeTuning } from '../collision/graze';
import { frontOf } from '../depot/depots';
import { createPilot, PILOT } from '../onfoot/pilot';
import { walkTo } from '../onfoot/walk';
import type { FootWorld } from '../onfoot/world';
import { drawnGroundSlabs, groundTop, KERB, type GroundSlab } from './ground';
import { interiorFor } from './interior';
import { bakedGlb } from './kitMeshes.checks';
import { OPEN_PREFAB_IDS, PREFAB_IDS, TOWER_IDS, type KitId } from './kits';
import type { Building, CityLayout } from './layout';
import {
	OPEN_PREFABS,
	PREFABS,
	placeRect,
	prefabBuilding,
	prefabKit,
	prefabOf,
	type Prefab,
	type PrefabKind
} from './prefabs';
import { citySim, type CitySim } from './simCity';
import { simFootWorld } from './simFoot';

const KINDS: readonly PrefabKind[] = [...PREFAB_IDS, ...TOWER_IDS];
const near = 0.02;

/** A city with every building that is a prefab, and its foot world (`search` as the game's). */
const cities = new Map<string, { sim: CitySim; world: FootWorld }>();
function cityOf(search: string, seed: number) {
	const key = `${search}#${seed}`;
	let c = cities.get(key);
	if (!c) {
		const sim = citySim(search, seed, { lowPower: false, graze: defaultGrazeTuning });
		cities.set(key, (c = { sim, world: simFootWorld(sim, search, false) }));
	}
	return c;
}

/** Each kind as the city lays it (`prefabBuilding`), on a real prefab's lot of the seed-5 city. */
function seated(kind: PrefabKind, open = false): { b: Building; layout: CityLayout } {
	const layout = cityOf('', 5).sim.layout;
	const id = layout.buildings.findIndex((q) => q.prefab);
	const b0 = layout.buildings[id]!;
	const b = prefabBuilding(b0, kind, frontOf(layout, b0)!.side, open);
	return {
		b,
		layout: { ...layout, buildings: layout.buildings.map((q, i) => (i === id ? b : q)) }
	};
}

/** A point of a placed prefab's own frame (the pack's), in the world. */
const atOf = (b: Building) => (x: number, z: number) => {
	const r = placeRect({ x0: x, x1: x, z0: z, z1: z }, b.prefab!.x, b.prefab!.z, b.prefab!.yaw);
	return { x: r.x0, z: r.z0 };
};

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
					// A cut slab's bounds may reach round it: its own polygon must cover none of it.
					grid(inner).some(([x, z]) => covers(g, x, z))
			);
			expect(over, kind).toEqual([]);
			// What the pilot stands on there is the floor's top: the paving whole.
			const mid = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
			expect(groundTop(layout, mid.x, mid.z)).toBeCloseTo(b.prefab!.y + p.floor.top, 3);
		}
	});
});

/** A 9 x 9 grid of points over a rect, its edges included. */
function grid(r: { x0: number; x1: number; z0: number; z1: number }): [number, number][] {
	const out: [number, number][] = [];
	for (let i = 0; i <= 8; i++)
		for (let j = 0; j <= 8; j++)
			out.push([r.x0 + ((r.x1 - r.x0) * i) / 8, r.z0 + ((r.z1 - r.z0) * j) / 8]);
	return out;
}

/** Whether a slab's footprint (its rect, or its convex polygon) covers (x, z). */
function covers(g: GroundSlab, x: number, z: number): boolean {
	if (x < g.x0 || x > g.x1 || z < g.z0 || z > g.z1) return false;
	const p = g.poly;
	if (!p) return true;
	let sign = 0;
	for (let i = 0; i < p.length; i++) {
		const [ax, az] = p[i]!,
			[bx, bz] = p[(i + 1) % p.length]!;
		const c = (bx - ax) * (z - az) - (bz - az) * (x - ax);
		if (Math.abs(c) < 1e-9) continue;
		if (sign && Math.sign(c) !== sign) return false;
		sign = Math.sign(c);
	}
	return true;
}

/** Upward faces of a baked prefab under 0.3 m (its frame, its scale): area by height (cm), in a rect if given. */
function lowFaces(
	doc: Document,
	item: string,
	scale: number,
	rect?: { x0: number; x1: number; z0: number; z1: number }
): Map<number, number> {
	const node = doc
		.getRoot()
		.listScenes()[0]!
		.listChildren()
		.find((n) => n.getName() === item)!;
	const by = new Map<number, number>();
	for (const prim of node.getMesh()!.listPrimitives()) {
		const pos = prim.getAttribute('POSITION')!;
		const idx = prim.getIndices()!;
		const v = (i: number) => pos.getElement(idx.getScalar(i), [0, 0, 0]).map((c) => c * scale);
		for (let i = 0; i < idx.getCount(); i += 3) {
			const [a, b, c] = [v(i), v(i + 1), v(i + 2)] as [number[], number[], number[]];
			const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
			const w = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
			const n = [
				u[1]! * w[2]! - u[2]! * w[1]!,
				u[2]! * w[0]! - u[0]! * w[2]!,
				u[0]! * w[1]! - u[1]! * w[0]!
			];
			const len = Math.hypot(n[0]!, n[1]!, n[2]!);
			if (!len || n[1]! / len < 0.95) continue;
			const y = (a[1]! + b[1]! + c[1]!) / 3;
			if (y > 0.3) continue;
			const cx = (a[0]! + b[0]! + c[0]!) / 3,
				cz = (a[2]! + b[2]! + c[2]!) / 3;
			if (rect && (cx < rect.x0 || cx > rect.x1 || cz < rect.z0 || cz > rect.z1)) continue;
			const k = Math.round(y * 100);
			by.set(k, (by.get(k) ?? 0) + len / 2);
		}
	}
	return by;
}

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

describe('the pilot walks in from the pavement with no step down (#1500)', () => {
	/** A pilot on the pavement at a point of `b`'s frame, walked to another; and the floor it ends on. */
	function walkIn(
		search: string,
		kind: PrefabKind,
		from: [number, number],
		to: [number, number],
		open = false
	) {
		const { sim, world } = cityOf(search, 5);
		const b = sim.layout.buildings.find((q) => q.prefab?.id === kind && !!q.prefab.open === open)!;
		expect(b, kind).toBeDefined();
		const at = atOf(b);
		const a = at(...from);
		const pavement = groundTop(sim.layout, a.x, a.z);
		const pilot = createPilot({ x: a.x, y: pavement, z: a.z }, 0);
		const walked = walkTo(pilot, [at(...to)], world, PILOT, { seconds: 10 });
		return { b, walked, pavement };
	}

	// Each: from the pavement before its front into its ground floor, in its own frame.
	for (const [kind, from, to] of [
		// Into the garage's ground floor beside the entrance's booth, between its columns.
		['parking_garage', [3, 21], [3, 4]],
		// Under the bank's portico to its door.
		['bank', [0, 12], [0, 7.6]],
		// Up the city hall's portico, between its columns, to its front wall.
		['city_hall', [0, 13], [0, 6.6]]
	] as const)
		it(`${kind}: onto its floor, level with the pavement`, () => {
			const { b, walked, pavement } = walkIn('', kind, [...from], [...to]);
			expect(walked.reached).toBe(1);
			expect(walked.lowest).toBeGreaterThan(pavement - near);
			// On the model's own floor's top, not on paving over it nor a kerb under it.
			const top = b.prefab!.y + (prefabOf(b.prefab!).floor?.top ?? 0);
			expect(walked.pilot.position.y).toBeCloseTo(top, 2);
			expect(walked.pilot.position.y).toBeCloseTo(pavement, 1);
		});

	it('the warehouse: up its steps from the pavement, the first a step up, never down', () => {
		const { b, walked, pavement } = walkIn('', 'warehouse', [0, 20.5], [0, 15]);
		expect(walked.reached).toBe(1);
		expect(walked.lowest).toBeGreaterThan(pavement - near);
		expect(walked.pilot.position.y).toBeCloseTo(b.prefab!.y + 1.2, 2);
	});

	for (const kind of OPEN_PREFAB_IDS)
		it(`the walk-in ${kind}: through its street door onto its ground floor, a step up at most`, () => {
			const { sim } = cityOf('?prefabdoors=open', 5);
			const id = sim.layout.buildings.findIndex((q) => q.prefab?.id === kind && q.prefab.open);
			const b = sim.layout.buildings[id]!;
			const p = OPEN_PREFABS[kind];
			const body = p.parts.at(-1)!;
			const ground = interiorFor(sim.layout, id).floors.find((f) => f.level === 0)!;
			// Our ground floor over the model's (5 cm, as every building's: interior GROUND).
			expect(ground.y - pavementOf(sim.layout, b, body.z1 + 3)).toBeGreaterThanOrEqual(-near);
			expect(ground.y - pavementOf(sim.layout, b, body.z1 + 3)).toBeLessThan(0.1);
			const { walked, pavement } = walkIn(
				'?prefabdoors=open',
				kind,
				[p.enter!.doors[0]!, body.z1 + 3],
				[p.enter!.doors[0]!, body.z1 - 3],
				true
			);
			expect(walked.reached).toBe(1);
			expect(walked.lowest).toBeGreaterThan(pavement - near);
			expect(walked.pilot.position.y).toBeCloseTo(ground.y, 2);
		});
});

/** The pavement's top `out` metres along a prefab's own +z, on its middle line. */
function pavementOf(layout: CityLayout, b: Building, out: number): number {
	const a = atOf(b)(0, out);
	return groundTop(layout, a.x, a.z);
}
