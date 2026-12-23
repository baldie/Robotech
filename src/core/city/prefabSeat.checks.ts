// What prefabSeat.test.ts and prefabSeat.sweep.test.ts share (#2713).
import { type Document } from '@gltf-transform/core';
import { defaultGrazeTuning } from '../collision/graze';
import { frontOf } from '../depot/depots';
import type { FootWorld } from '../onfoot/world';
import { groundTop } from './ground';
import { PREFAB_IDS, TOWER_IDS } from './kits';
import type { Building, CityLayout } from './layout';
import { placeRect, prefabBuilding, type PrefabKind } from './prefabs';
import { citySim, type CitySim } from './simCity';
import { simFootWorld } from './simFoot';

export const KINDS: readonly PrefabKind[] = [...PREFAB_IDS, ...TOWER_IDS];
export const near = 0.02;

/** A city with every building that is a prefab, and its foot world (`search` as the game's). */
export const cities = new Map<string, { sim: CitySim; world: FootWorld }>();
export function cityOf(search: string, seed: number) {
	const key = `${search}#${seed}`;
	let c = cities.get(key);
	if (!c) {
		const sim = citySim(search, seed, { lowPower: false, graze: defaultGrazeTuning });
		cities.set(key, (c = { sim, world: simFootWorld(sim, search, false) }));
	}
	return c;
}

/** Each kind as the city lays it (`prefabBuilding`), on a real prefab's lot of the seed-5 city. */
export function seated(kind: PrefabKind, open = false): { b: Building; layout: CityLayout } {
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
export const atOf = (b: Building) => (x: number, z: number) => {
	const r = placeRect({ x0: x, x1: x, z0: z, z1: z }, b.prefab!.x, b.prefab!.z, b.prefab!.yaw);
	return { x: r.x0, z: r.z0 };
};

/** Upward faces of a baked prefab under 0.3 m (its frame, its scale): area by height (cm), in a rect if given. */
export function lowFaces(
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

/** The pavement's top `out` metres along a prefab's own +z, on its middle line. */
export function pavementOf(layout: CityLayout, b: Building, out: number): number {
	const a = atOf(b)(0, out);
	return groundTop(layout, a.x, a.z);
}
