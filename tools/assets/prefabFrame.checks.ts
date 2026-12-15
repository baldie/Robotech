// The pre-built buildings' parts held to their models as the game draws them
// (#1413): the checks behind prefabFrame.test.ts (a sample) and
// prefabFrame.sweep.test.ts (every kind, every way round). Not a test file.
//
// Each prefab is laid on a lot by core/city/prefabs prefabBuilding, and its
// committed baked model (the sealed kit, opened in memory: no LFS) is put
// where render/city/prefabView puts it (core/city/prefabs prefabPlacements),
// through the render's own transform (render/city/kitFrame, as kitView draws
// it): `drawnPositions` (the pack's x negated) and `placementMatrix`. So
// the parts and the model meet in the world, as a pilot meets them.
//
//  - Its footprint on the lot is the drawn model's, to 0.1 m.
//  - Every part or stand-in box off its centre line (one that would land
//    somewhere else if the frames disagreed in x) is bounded by the model:
//    from points inside it, the model's surface lies close past each of its
//    sides (`enclosure`). Drawn mirrored, the garage's booth, ramp lane and
//    stair core, the city hall's stair tower and the bank's shut doors stood
//    in open air: 0 of their points bounded.
//  - A landmark tower's parts, set in by its inset, lie in what its drawn model
//    is solid through each part's band (tools/assets/section, as
//    towerParts.test checks it in the pack's frame).
import type { CityLayout, Building } from '../../src/core/city/layout';
import type { KitId } from '../../src/core/city/kits';
import type { Side } from '../../src/core/depot/depots';
import {
	OPEN_PREFABS,
	PREFABS,
	placeRect,
	prefabBuilding,
	prefabKit,
	prefabOf,
	prefabPlacements,
	type PrefabBox,
	type PrefabKind
} from '../../src/core/city/prefabs';
import { drawnPositions, placementMatrix } from '../../src/render/city/kitFrame';
import { bandSolid, boxInside, gridFor, type Triangles } from './section';
import { kitTriangles } from './towerSolid';

/** The four ways a prefab's front can face. */
export const SIDES: readonly Side[] = ['z1', 'x1', 'z0', 'x0'];

/** A box off its prefab's centre line by more than this (m) would move if x were negated. */
const OFF_CENTRE = 0.2;
/** How far past a box's side the model's surface may lie (m). */
const REACH = 0.35;
/** A box thinner than this (m) along an axis is not probed along it (a parapet across its thickness, a door leaf). */
const THIN = 0.5;
/** At least this share of a box's points bounded on every side (the garage's ramp lane, a slope in a solid box, 0.42). */
export const BOUNDED = 0.2;

interface Box {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

const models = new Map<KitId, Promise<Map<string, Triangles>>>();
const trianglesOf = (kit: KitId) => {
	if (!models.has(kit)) models.set(kit, kitTriangles(kit));
	return models.get(kit)!;
};

/** A prefab laid on a lot with room to spare, its front on `side`. */
export function laid(kind: PrefabKind, side: Side, open: boolean): Building {
	const lot = { x0: -100, x1: 100, z0: -100, z1: 100 };
	return prefabBuilding({ lot } as Building, kind, side, open);
}

/** The building's model in the world, as render/city/prefabView and kitView draw it. */
export async function drawnModel(b: Building): Promise<Triangles> {
	const { placement } = prefabPlacements({ buildings: [b] } as unknown as CityLayout)[0]!;
	const kit = placement.item.split('/')[0] as KitId;
	const tris = (await trianglesOf(kit)).get(b.prefab!.id);
	if (!tris) throw new Error(`no baked ${placement.item}`);
	const m = new Float32Array(16);
	placementMatrix(m, 0, placement);
	const p = drawnPositions(tris);
	const out = new Float32Array(p.length);
	for (let i = 0; i < p.length; i += 3) {
		const x = p[i]!,
			y = p[i + 1]!,
			z = p[i + 2]!;
		out[i] = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
		out[i + 1] = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
		out[i + 2] = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
	}
	return out;
}

/** The nearest triangle crossed by the horizontal ray from `p` along axis `a` (0 x, 2 z), sign `s`. */
function hit(t: Triangles, near: readonly number[], p: readonly number[], a: 0 | 2, s: 1 | -1) {
	const b = a === 0 ? 2 : 0;
	let best = Infinity;
	for (const i of near) {
		// Where the ray's line pierces the triangle, on the plane across it (y and the other axis).
		const u0 = t[i + 1]!,
			v0 = t[i + b]!,
			u1 = t[i + 4]!,
			v1 = t[i + 3 + b]!,
			u2 = t[i + 7]!,
			v2 = t[i + 6 + b]!;
		const d = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
		if (Math.abs(d) < 1e-12) continue;
		const l0 = ((v1 - v2) * (p[1]! - u2) + (u2 - u1) * (p[b]! - v2)) / d;
		const l1 = ((v2 - v0) * (p[1]! - u2) + (u0 - u2) * (p[b]! - v2)) / d;
		const l2 = 1 - l0 - l1;
		if (l0 < 0 || l1 < 0 || l2 < 0) continue;
		const along = (l0 * t[i + a]! + l1 * t[i + 3 + a]! + l2 * t[i + 6 + a]! - p[a]!) * s;
		if (along >= 0 && along < best) best = along;
	}
	return best;
}

/**
 * The share of a grid of points inside `q` (4 x 4 on plan, 3 up) from which the
 * model's surface lies within REACH past each of q's sides, along x and z (an
 * axis q is thinner than THIN along is not probed). 1: the model bounds the box
 * all round; 0: the box stands where the model has nothing.
 */
export function enclosure(t: Triangles, q: Box): number {
	const pad = REACH + 0.5;
	const near: number[] = [];
	for (let i = 0; i < t.length; i += 9) {
		const xs = [t[i]!, t[i + 3]!, t[i + 6]!],
			ys = [t[i + 1]!, t[i + 4]!, t[i + 7]!],
			zs = [t[i + 2]!, t[i + 5]!, t[i + 8]!];
		if (Math.max(...xs) < q.x0 - pad || Math.min(...xs) > q.x1 + pad) continue;
		if (Math.max(...zs) < q.z0 - pad || Math.min(...zs) > q.z1 + pad) continue;
		if (Math.max(...ys) < q.y0 || Math.min(...ys) > q.y1) continue;
		near.push(i);
	}
	const e = 0.05;
	let bounded = 0,
		all = 0;
	for (let i = 0; i < 4; i++)
		for (let j = 0; j < 4; j++)
			for (let k = 0; k < 3; k++) {
				const x = q.x0 + e + ((q.x1 - q.x0 - 2 * e) * (i + 0.5)) / 4,
					z = q.z0 + e + ((q.z1 - q.z0 - 2 * e) * (j + 0.5)) / 4,
					y = q.y0 + e + ((q.y1 - q.y0 - 2 * e) * (k + 0.5)) / 3;
				const p = [x, y, z];
				all++;
				let ok = true;
				if (q.x1 - q.x0 >= THIN)
					ok &&=
						hit(t, near, p, 0, 1) <= q.x1 - x + REACH && hit(t, near, p, 0, -1) <= x - q.x0 + REACH;
				if (q.z1 - q.z0 >= THIN)
					ok &&=
						hit(t, near, p, 2, 1) <= q.z1 - z + REACH && hit(t, near, p, 2, -1) <= z - q.z0 + REACH;
				if (ok) bounded++;
			}
	return bounded / all;
}

/** A box of the prefab's own frame where the building stands it in the world. */
function placed(b: Building, q: PrefabBox): Box {
	const { x, y, z, yaw } = b.prefab!;
	return { ...placeRect(q, x, z, yaw), y0: y + q.y0, y1: y + q.y1 };
}

/** Plan bounds of triangles. */
function planOf(t: Triangles) {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (let i = 0; i < t.length; i += 3) {
		x0 = Math.min(x0, t[i]!);
		x1 = Math.max(x1, t[i]!);
		z0 = Math.min(z0, t[i + 2]!);
		z1 = Math.max(z1, t[i + 2]!);
	}
	return { x0, x1, z0, z1 };
}

/** Prefab `kind` (walk-in with `open`) laid facing `side`, held to its drawn model; problems pushed onto `bad`. */
export async function checkPrefabFrame(
	kind: PrefabKind,
	side: Side,
	open: boolean,
	bad: string[]
): Promise<void> {
	const b = laid(kind, side, open);
	const p = prefabOf({ id: kind, open });
	const at = `${open ? 'walk-in ' : ''}${kind} facing ${side}`;
	const tris = await drawnModel(b);
	// Its footprint is the drawn model's.
	const foot = placed(b, { ...p.foot, y0: 0, y1: 0 });
	const plan = planOf(tris);
	for (const k of ['x0', 'x1', 'z0', 'z1'] as const)
		if (Math.abs(foot[k] - plan[k]) > 0.1)
			bad.push(`${at}: its foot's ${k} at ${foot[k]}, the drawn model's at ${plan[k].toFixed(2)}`);
	if (prefabKit(kind) === 'towers') {
		// Each band's parts, set in, inside what the drawn model is solid through the band.
		const g = gridFor(tris);
		const bands = new Map<string, Uint8Array>();
		for (const q of p.parts) {
			// In the world, as the model is drawn: seated on the paving (#1500).
			const r = placed(b, q);
			const key = `${r.y0}:${r.y1}`;
			if (!bands.has(key)) bands.set(key, bandSolid(tris, r.y0, r.y1, g));
			const s = p.inset;
			const stand = { x0: r.x0 + s, x1: r.x1 - s, z0: r.z0 + s, z1: r.z1 - s };
			if (!boxInside(bands.get(key)!, g, stand))
				bad.push(`${at}: part ${JSON.stringify(q)} outside its drawn model`);
		}
		return;
	}
	const boxes: [string, PrefabBox][] = [
		...p.parts.map((q, i): [string, PrefabBox] => [`part ${i}`, q]),
		...(p.standIn ?? []).map((q, i): [string, PrefabBox] => [`stand-in ${i}`, q])
	];
	for (const [name, q] of boxes) {
		if (Math.abs(q.x0 + q.x1) <= 2 * OFF_CENTRE) continue;
		const share = enclosure(tris, placed(b, q));
		if (share < BOUNDED)
			bad.push(
				`${at}: ${name} ${JSON.stringify(q)} bounded by its drawn model at ${share.toFixed(2)}`
			);
	}
}

/** Every kind of prefab, sealed and walk-in, as [kind, open]. */
export const ALL_KINDS: readonly (readonly [PrefabKind, boolean])[] = [
	...(Object.keys(PREFABS) as PrefabKind[]).map((k) => [k, false] as const),
	...(Object.keys(OPEN_PREFABS) as PrefabKind[]).map((k) => [k, true] as const)
];
