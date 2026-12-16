// A kit's collision held to its model as the game draws it (#1525, the check of
// David's A on #1506, taking over #1441's audit): the checks behind
// bakedCollision.test.ts (a sample) and bakedCollision.sweep.test.ts (every
// pre-built building, every way round). Not a test file.
//
// The building is laid on a lot by core (core/city/prefabs prefabBuilding),
// its model put where the render draws it (prefabFrame.checks drawnModel:
// render/city/kitFrame, the pack's x negated, then the placement's matrix), so
// the parts and the model meet in the world as a pilot meets them. Two ways:
//
//  - Its parts stand on the model: every face of a part that nothing else of
//    it covers (a wall's outside, a deck's top, a ramp's slope) lies within
//    FIT.reach of the model's surface, at points FIT.step apart, or is shut
//    flush over an opening: a reveal no deeper than the bake's notch (a window's,
//    a doorway's), or a sealed room behind it (a sealed building has no inside).
//    And a quarter of each part's exposed face at least lies on the model. A box
//    standing where the model has nothing, or a roof a storey off, fails.
//  - The model is in its parts: every face of the model bigger than FIT.big
//    (a wall, a slab, a deck, a ramp), at points FIT.step apart, lies within
//    FIT.reach of a part's surface or inside one. A deck left out, a wall
//    standing a metre proud of its box, fails. What the bake leaves out on
//    purpose (tools/assets/prefabBake PREFAB_BAKE `leave`: a sign, a
//    flag) is left out here too, and so is what lies under the pavement.
import type { Building } from '../../src/core/city/layout';
import type { Side } from '../../src/core/depot/depots';
import { placeRect, type PrefabKind } from '../../src/core/city/prefabs';
import type { PrefabId } from '../../src/core/city/kits';
import { drawnModel, laid } from './prefabFrame.checks';
import { PREFAB_HOLLOW } from './kits';
import { PREFAB_BAKE } from './prefabBake';
import { KERB } from '../../src/core/city/ground';
import type { Triangles } from './section';

export const FIT = {
	/** How far a part's face may lie from the model's surface, and the model's from a part's (m): a grid cell's worth. */
	reach: 0.11,
	/** Points this far apart on a face (m). */
	step: 0.5,
	/** A model's face at least this big (m²) is held to the parts: a wall, a slab, a ramp; no trim. */
	big: 0.5,
	/** A point this far out from a part's face (m) inside another part: that face is covered, no surface. */
	cover: 0.03,
	/** At least this share of a part's exposed face (eight points or more) lies on the model, or shut over an opening: no part stands in the air. */
	onModel: 0.25
} as const;

export interface WBox {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
	/** A wedge's slanted top: its height falls by `drop` toward `side`. */
	readonly slope?: { readonly side: Side; readonly drop: number };
}

/** The top of a part at (x, z) on plan: a wedge's slant, or its flat top. */
function topAt(q: WBox, x: number, z: number): number {
	if (!q.slope) return q.y1;
	const { side, drop } = q.slope;
	const f =
		side === 'x0'
			? (q.x1 - x) / (q.x1 - q.x0)
			: side === 'x1'
				? (x - q.x0) / (q.x1 - q.x0)
				: side === 'z0'
					? (q.z1 - z) / (q.z1 - q.z0)
					: (z - q.z0) / (q.z1 - q.z0);
	return q.y1 - drop * Math.min(1, Math.max(0, f));
}

export const inside = (q: WBox, x: number, y: number, z: number, e = 0) =>
	x > q.x0 - e &&
	x < q.x1 + e &&
	z > q.z0 - e &&
	z < q.z1 + e &&
	y > q.y0 - e &&
	y < topAt(q, x, z) + e;

/** How far (x, y, z) is from part q's solid: 0 inside it. */
function fromPart(q: WBox, x: number, y: number, z: number): number {
	const dx = Math.max(q.x0 - x, 0, x - q.x1),
		dz = Math.max(q.z0 - z, 0, z - q.z1);
	const top = topAt(q, Math.min(q.x1, Math.max(q.x0, x)), Math.min(q.z1, Math.max(q.z0, z)));
	// Over a slant, its distance to the slanted plane (near enough at a ramp's grade: the drop is small on a run).
	const dy = Math.max(q.y0 - y, 0, y - top);
	return Math.hypot(dx, dy, dz);
}

/** The building's parts in the world, wedges with their slant. */
export function partsOf(b: Building): WBox[] {
	return b.parts.map((p) => ({
		x0: p.x0,
		x1: p.x1,
		y0: p.y0,
		y1: p.y1,
		z0: p.z0,
		z1: p.z1,
		...(p.shape === 'wedge' && p.slope ? { slope: { side: p.slope.side, drop: p.slope.drop } } : {})
	}));
}

/** A bucket grid over triangles on plan, for the nearest surface to a point. */
class Surface {
	private readonly cells = new Map<number, number[]>();
	private readonly seen: Uint32Array;
	private stamp = 0;
	constructor(
		readonly t: Triangles,
		private readonly cell = 1
	) {
		this.seen = new Uint32Array(t.length / 9);
		for (let i = 0; i < t.length; i += 9) {
			const xs = [t[i]!, t[i + 3]!, t[i + 6]!],
				zs = [t[i + 2]!, t[i + 5]!, t[i + 8]!];
			for (let a = Math.floor(Math.min(...xs) / cell); a <= Math.floor(Math.max(...xs) / cell); a++)
				for (
					let c = Math.floor(Math.min(...zs) / cell);
					c <= Math.floor(Math.max(...zs) / cell);
					c++
				) {
					const k = a * 100003 + c;
					let l = this.cells.get(k);
					if (!l) this.cells.set(k, (l = []));
					l.push(i);
				}
		}
	}

	/**
	 * The distance from p to the nearest triangle, looked for no farther than
	 * `reach` + a cell; the first found within `enough`, as soon as found.
	 */
	distance(x: number, y: number, z: number, reach: number, enough = 0): number {
		let best = Infinity;
		const r = Math.ceil(reach / this.cell);
		const a0 = Math.floor(x / this.cell),
			c0 = Math.floor(z / this.cell);
		const stamp = ++this.stamp;
		for (let a = a0 - r; a <= a0 + r; a++)
			for (let c = c0 - r; c <= c0 + r; c++)
				for (const i of this.cells.get(a * 100003 + c) ?? []) {
					if (this.seen[i / 9]! === stamp) continue;
					this.seen[i / 9] = stamp;
					// A degenerate sliver (no area) gives no closest point: its corners do.
					const d = pointTriangle(this.t, i, x, y, z);
					best = Math.min(
						best,
						Number.isFinite(d)
							? d
							: Math.min(
									...[0, 3, 6].map((k) =>
										Math.hypot(this.t[i + k]! - x, this.t[i + k + 1]! - y, this.t[i + k + 2]! - z)
									)
								)
					);
					if (best <= enough) return best;
				}
		return best;
	}
}

/** The distance from (px, py, pz) to triangle i of t (Ericson's closest point). */
function pointTriangle(t: Triangles, i: number, px: number, py: number, pz: number): number {
	const ax = t[i]!,
		ay = t[i + 1]!,
		az = t[i + 2]!;
	const abx = t[i + 3]! - ax,
		aby = t[i + 4]! - ay,
		abz = t[i + 5]! - az;
	const acx = t[i + 6]! - ax,
		acy = t[i + 7]! - ay,
		acz = t[i + 8]! - az;
	const apx = px - ax,
		apy = py - ay,
		apz = pz - az;
	const d1 = abx * apx + aby * apy + abz * apz,
		d2 = acx * apx + acy * apy + acz * apz;
	function at(u: number, v: number): number {
		const dx = ax + abx * u + acx * v - px,
			dy = ay + aby * u + acy * v - py,
			dz = az + abz * u + acz * v - pz;
		return Math.sqrt(dx * dx + dy * dy + dz * dz);
	}
	if (d1 <= 0 && d2 <= 0) return at(0, 0);
	const bpx = px - t[i + 3]!,
		bpy = py - t[i + 4]!,
		bpz = pz - t[i + 5]!;
	const d3 = abx * bpx + aby * bpy + abz * bpz,
		d4 = acx * bpx + acy * bpy + acz * bpz;
	if (d3 >= 0 && d4 <= d3) return at(1, 0);
	const vc = d1 * d4 - d3 * d2;
	if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
	const cpx = px - t[i + 6]!,
		cpy = py - t[i + 7]!,
		cpz = pz - t[i + 8]!;
	const d5 = abx * cpx + aby * cpy + abz * cpz,
		d6 = acx * cpx + acy * cpy + acz * cpz;
	if (d6 >= 0 && d5 <= d6) return at(0, 1);
	const vb = d5 * d2 - d1 * d6;
	if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
	const va = d3 * d6 - d5 * d4;
	if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
		const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
		return at(1 - w, w);
	}
	const den = 1 / (va + vb + vc);
	return at(vb * den, vc * den);
}

/** Points on part q's faces FIT.step apart (a wedge's top on its slant), each with its face's outward normal. */
function faceSamples(q: WBox): { p: [number, number, number]; n: [number, number, number] }[] {
	const out: { p: [number, number, number]; n: [number, number, number] }[] = [];
	const ticks = (a: number, b: number) => {
		const n = Math.max(1, Math.round((b - a) / FIT.step));
		return Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);
	};
	for (const x of ticks(q.x0, q.x1))
		for (const z of ticks(q.z0, q.z1)) {
			out.push({ p: [x, topAt(q, x, z), z], n: [0, 1, 0] });
			out.push({ p: [x, q.y0, z], n: [0, -1, 0] });
		}
	for (const z of ticks(q.z0, q.z1))
		for (const s of [0, 1] as const) {
			const x = s ? q.x1 : q.x0;
			for (const y of ticks(q.y0, topAt(q, x, z)))
				out.push({ p: [x, y, z], n: [s ? 1 : -1, 0, 0] });
		}
	for (const x of ticks(q.x0, q.x1))
		for (const s of [0, 1] as const) {
			const z = s ? q.z1 : q.z0;
			for (const y of ticks(q.y0, topAt(q, x, z)))
				out.push({ p: [x, y, z], n: [0, 0, s ? 1 : -1] });
		}
	return out;
}

type Room = { readonly min: readonly number[]; readonly max: readonly number[] };

/** Rooms of a prefab's frame in the world, as boxes (core/city/prefabs placeRect, seated). */
function placed(b: Building, rooms: readonly Room[]): WBox[] {
	const { x, y, z, yaw } = b.prefab!;
	return rooms.map((r) => ({
		...placeRect({ x0: r.min[0], x1: r.max[0], z0: r.min[2], z1: r.max[2] }, x, z, yaw),
		y0: y + r.min[1],
		y1: y + r.max[1]
	}));
}

/** What its bake leaves out (a sign, a flag), in the world. */
export const leftOut = (b: Building) =>
	placed(b, PREFAB_BAKE[b.prefab!.id as PrefabId]?.leave ?? []);

/** Its sealed rooms (the bake's hollow and the rest it seals), in the world. */
export function sealedRooms(b: Building): WBox[] {
	const id = b.prefab!.id as PrefabId;
	const hollow = PREFAB_HOLLOW[id];
	return placed(b, [...(hollow ? [hollow] : []), ...(PREFAB_BAKE[id]?.sealed ?? [])]);
}

/** How deep a reveal a part may stand flush over (m): a window's, a doorway's, a glazing bar's bay. */
export const NOTCH = 0.4;

/** How far in a face over a sealed opening may stand from the sealed room behind it (m): a wall's depth. */
const SHUT = 1;

/** How a building's parts fit its drawn model. */
export interface Fit {
	/** Exposed part-face points farther than FIT.reach from the model: where, and how far. */
	readonly loose: { readonly at: readonly number[]; readonly off: number }[];
	/** Big model-face points farther than FIT.reach from every part: where, and how far. */
	readonly bare: { readonly at: readonly number[]; readonly off: number }[];
	/** Parts too little of whose exposed face lies on the model (FIT.onModel): in the air. */
	readonly floating: readonly (readonly number[])[];
	/** How many points of each were held; `shut`, part-face points over an opening deeper than a reveal (a sealed doorway). */
	readonly held: { readonly faces: number; readonly model: number; readonly shut: number };
}

/** How building `b`'s parts fit its model as drawn. */
export async function fitOf(b: Building): Promise<Fit> {
	const tris = await drawnModel(b);
	const surface = new Surface(tris);
	const parts = partsOf(b);
	const loose: Fit['loose'][number][] = [];
	const rooms = sealedRooms(b);
	/** How many of each part's exposed points lie on the model. */
	const on = new Map<WBox, number>();
	const exposed = new Map<WBox, number>();
	let faces = 0,
		shuts = 0;
	for (const q of parts)
		for (const { p, n } of faceSamples(q)) {
			const o = [
				p[0] + n[0] * FIT.cover,
				p[1] + n[1] * FIT.cover,
				p[2] + n[2] * FIT.cover
			] as const;
			if (parts.some((r) => r !== q && inside(r, o[0], o[1], o[2]))) continue;
			// The ground under it is the street's, not the model's: a footing's underside is held to nothing.
			if (n[1] < 0 && p[1] <= b.prefab!.y + 0.05) continue;
			exposed.set(q, (exposed.get(q) ?? 0) + 1);
			faces++;
			const off = surface.distance(p[0], p[1], p[2], FIT.reach + 1, FIT.reach);
			if (off <= FIT.reach) {
				on.set(q, (on.get(q) ?? 0) + 1);
				continue;
			}
			// Shut flush over an opening: a reveal no deeper than NOTCH behind it, or a sealed room.
			let shut = false;
			for (let d = 0.025; d <= SHUT && !shut; d += 0.025) {
				const x = p[0] - n[0] * d,
					y = p[1] - n[1] * d,
					z = p[2] - n[2] * d;
				if (rooms.some((r) => inside(r, x, y, z))) shut = true;
				// Into the model's surface: the back of a reveal, or (past one) a wall it stands proud of.
				else if (surface.distance(x, y, z, 0.1, 0.03) <= 0.03) {
					shut = d <= NOTCH + FIT.reach;
					break;
				}
			}
			if (!shut) loose.push({ at: p.map((v) => Math.round(v * 100) / 100), off });
			else {
				on.set(q, (on.get(q) ?? 0) + 1);
				if (off > NOTCH + FIT.reach) shuts++;
			}
		}
	// A part none of whose face lies on the model stands in the air, shut flush or not.
	const floating = parts
		.filter((q) => (exposed.get(q) ?? 0) >= 8 && (on.get(q) ?? 0) < FIT.onModel * exposed.get(q)!)
		.map((q) => [q.x0, q.y0, q.z0, q.x1, q.y1, q.z1].map((v) => Math.round(v * 100) / 100));
	const left = leftOut(b);
	const bare: Fit['bare'][number][] = [];
	let model = 0;
	for (let i = 0; i < tris.length; i += 9) {
		const ux = tris[i + 3]! - tris[i]!,
			uy = tris[i + 4]! - tris[i + 1]!,
			uz = tris[i + 5]! - tris[i + 2]!;
		const vx = tris[i + 6]! - tris[i]!,
			vy = tris[i + 7]! - tris[i + 1]!,
			vz = tris[i + 8]! - tris[i + 2]!;
		const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
		if (area < FIT.big) continue;
		// About one point per FIT.step square of it.
		const n = Math.max(1, Math.ceil(Math.sqrt(2 * area) / FIT.step));
		for (let a = 0; a < n; a++)
			for (let c = 0; c < n - a; c++) {
				const s = (a + 1 / 3) / n,
					r = (c + 1 / 3) / n;
				const x = tris[i]! + ux * s + vx * r,
					y = tris[i + 1]! + uy * s + vy * r,
					z = tris[i + 2]! + uz * s + vz * r;
				// What the bake leaves out, and what is under the pavement (the street's own ground there).
				if (left.some((q) => inside(q, x, y, z)) || y <= KERB + 0.01) continue;
				model++;
				let off = Infinity;
				for (const q of parts) off = Math.min(off, fromPart(q, x, y, z));
				if (off > FIT.reach)
					bare.push({ at: [x, y, z].map((v) => Math.round(v * 100) / 100), off });
			}
	}
	return { loose, bare, floating, held: { faces, model, shut: shuts } };
}

/** At most this share of a building's exposed part-face points off the model, and a tenth of it of the model's big faces off its parts. */
export const STRAY = 0.01;

/** Building `b` (a sealed Tactical City prefab) held to its drawn model; problems pushed onto `bad`, a few of each. */
export async function checkBakedFit(b: Building, bad: string[]): Promise<Fit> {
	const fit = await fitOf(b);
	const at = `${b.prefab!.id} at ${b.prefab!.x}, ${b.prefab!.z} turned ${Math.round((b.prefab!.yaw * 180) / Math.PI)}°`;
	const worst = <T extends { off: number }>(l: readonly T[]) =>
		[...l].sort((p, q) => q.off - p.off).slice(0, 3);
	if (fit.loose.length > STRAY * fit.held.faces)
		for (const l of worst(fit.loose))
			bad.push(
				`${at}: a part's face at ${l.at.join(', ')} is ${l.off.toFixed(2)} m off the model (${fit.loose.length} of ${fit.held.faces} such)`
			);
	for (const f of fit.floating.slice(0, 3))
		bad.push(`${at}: part ${f.join(', ')} hardly touches the model`);
	if (fit.bare.length > (STRAY / 10) * fit.held.model)
		for (const l of worst(fit.bare))
			bad.push(
				`${at}: the model at ${l.at.join(', ')} is ${l.off.toFixed(2)} m off its parts (${fit.bare.length} of ${fit.held.model} such)`
			);
	return fit;
}

/** Prefab `kind` laid on an open lot facing `side` (prefabFrame.checks laid), as the city lays it. */
export const laidFacing = (kind: PrefabKind, side: Side): Building => laid(kind, side, false);
