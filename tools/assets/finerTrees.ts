// The Earth town's trees, finer than the pack made them (#4294). EH98's models
// were never cut down: their crowns are twenty-sided blobs and their limbs five-
// to seven-sided tubes, every triangle of them baked. Beside the Cyclone they
// read as folded paper, so the detail is modelled in here, from the pack's own
// parts: each blob becomes a rounded clump of leaf puffs over the same shape, and
// each limb a tube through the same rings, bent smoothly, its bark ridged, its
// foot spread. Colours, places and the tree's overall size stay the pack's, so
// the model is its own far copy: nothing about it moves as the copies hand over.
// The bushes and desert shrubs (#4504) are the same blobs with no limbs, and
// take the same leaves.
//
// Pure and seeded: the same model gives the same triangles.
import { seeded } from '../../src/core/breach/random';

export type V3 = [number, number, number];
export interface Tri {
	p: [V3, V3, V3];
	mat: string;
	c: string;
}

/** How fine a copy is. */
export interface Fineness {
	/** Each edge of a blob's twenty faces is cut in this many: 20 x cuts² triangles, less those hidden in the crown. */
	readonly cuts: number;
	/** Sprigs of leaves standing off a blob of LEAF.on metres (more on a bigger one), and the leaves in one. */
	readonly sprigs: number;
	readonly leaves: number;
	/** Sides of the trunk, and of a limb. */
	readonly trunk: number;
	readonly limb: number;
	/** Rings laid between two of the pack's, on the trunk and on a limb. */
	readonly trunkRings: number;
	readonly limbRings: number;
}
/** Beside the player. */
export const NEAR: Fineness = {
	cuts: 4,
	sprigs: 34,
	leaves: 3,
	trunk: 12,
	limb: 7,
	trunkRings: 3,
	limbRings: 2
};
/** A dead tree beside the player: all limbs, two dozen of them. */
export const BARE: Fineness = {
	cuts: 0,
	sprigs: 0,
	leaves: 0,
	trunk: 10,
	limb: 6,
	trunkRings: 3,
	limbRings: 1
};
/** Across the street. */
export const MID: Fineness = {
	cuts: 3,
	sprigs: 14,
	leaves: 2,
	trunk: 8,
	limb: 5,
	trunkRings: 1,
	limbRings: 1
};
/** A bush beside the player: blobs a third of a crown's, so fewer cuts show and more sprigs are needed (#4504). */
export const BUSH_NEAR: Fineness = {
	cuts: 3,
	sprigs: 46,
	leaves: 3,
	trunk: 0,
	limb: 0,
	trunkRings: 0,
	limbRings: 0
};
/** ...and across the street. */
export const BUSH_MID: Fineness = { ...BUSH_NEAR, cuts: 2, sprigs: 22, leaves: 2 };

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const len = (a: V3) => Math.hypot(...a);
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
const mean = (vs: readonly V3[]): V3 => mul(vs.reduce(add, [0, 0, 0]), 1 / vs.length);

const keyOf = (v: V3) => v.map((x) => Math.round(x * 1e3)).join();

export interface Part {
	readonly tris: readonly Tri[];
	readonly points: readonly V3[];
}

/** The pieces a model is made of: triangles that share corners. */
export function partsOf(tris: readonly Tri[]): Part[] {
	const up = new Map<string, string>();
	const root = (k: string): string => {
		let at = k;
		while (up.get(at) !== at) at = up.get(at)!;
		return at;
	};
	for (const t of tris) {
		const keys = t.p.map(keyOf);
		for (const k of keys) if (!up.has(k)) up.set(k, k);
		up.set(root(keys[0]!), root(keys[1]!));
		up.set(root(keys[1]!), root(keys[2]!));
	}
	const parts = new Map<string, { tris: Tri[]; points: Map<string, V3> }>();
	for (const t of tris) {
		const r = root(keyOf(t.p[0]));
		let part = parts.get(r);
		if (!part) parts.set(r, (part = { tris: [], points: new Map() }));
		part.tris.push(t);
		for (const v of t.p) part.points.set(keyOf(v), v);
	}
	return [...parts.values()].map((p) => ({ tris: p.tris, points: [...p.points.values()] }));
}

/** A crown's blob: how far its skin stands from its middle, every way. */
interface Blob {
	readonly at: V3;
	readonly c: string;
	readonly mat: string;
	readonly skin: (way: V3) => number;
	/** Its middling radius (m). */
	readonly r: number;
	readonly seed: number;
}

/** Leaf puffs on one blob, how far the valleys between them sink, and how wide each spreads (radians). */
const PUFFS = { count: 12, sink: 0.27, least: 0.62, most: 0.88 } as const;
/** The skin a little inside the pack's corners: a blob's flat faces lay well within them, and the limbs showed under. */
const WITHIN = 0.95;

function blobOf(part: Part, seed: number): Blob {
	const at = mean(part.points);
	const pack = part.points.map((p) => {
		const d = sub(p, at);
		return { way: unit(d), r: len(d) };
	});
	const rnd = seeded(seed);
	const turn = rnd() * Math.PI * 2;
	const puffs = Array.from({ length: PUFFS.count }, (_, k) => {
		const y = 1 - (2 * (k + 0.5)) / PUFFS.count;
		const a = turn + k * Math.PI * (3 - Math.sqrt(5));
		const flat = Math.sqrt(1 - y * y);
		const off = () => (rnd() - 0.5) * 0.35;
		return {
			way: unit([flat * Math.cos(a) + off(), y + off(), flat * Math.sin(a) + off()]),
			wide: PUFFS.least + rnd() * (PUFFS.most - PUFFS.least)
		};
	});
	const skin = (way: V3) => {
		// The pack's twelve corners, blended round.
		let r = 0;
		let all = 0;
		for (const c of pack) {
			const w = Math.exp(7 * (dot(way, c.way) - 1));
			r += w * c.r;
			all += w;
		}
		let puff = 0;
		for (const p of puffs) {
			const off = Math.acos(Math.min(1, dot(way, p.way))) / p.wide;
			if (off < 1) puff = Math.max(puff, Math.sqrt(1 - off * off));
		}
		return WITHIN * (r / all) * (1 - PUFFS.sink + PUFFS.sink * puff);
	};
	return {
		at,
		c: part.tris[0]!.c,
		mat: part.tris[0]!.mat,
		skin,
		r: pack.reduce((n, p) => n + p.r, 0) / pack.length,
		seed
	};
}

/** The twenty faces of an icosahedron, each cut in `cuts`² and pushed out to the unit ball. */
export function ball(cuts: number): [V3, V3, V3][] {
	const g = (1 + Math.sqrt(5)) / 2;
	const v: V3[] = [];
	for (const a of [-1, 1]) for (const b of [-g, g]) v.push([0, a, b], [a, b, 0], [b, 0, a]);
	const out: [V3, V3, V3][] = [];
	const near = (a: V3, b: V3) => Math.abs(len(sub(a, b)) - 2) < 1e-6;
	for (let i = 0; i < 12; i++)
		for (let j = i + 1; j < 12; j++)
			for (let k = j + 1; k < 12; k++) {
				const a = v[i]!;
				let [b, c] = [v[j]!, v[k]!];
				if (!near(a, b) || !near(b, c) || !near(a, c)) continue;
				if (dot(cross(sub(b, a), sub(c, a)), a) < 0) [b, c] = [c, b];
				const at = (m: number, n: number) =>
					unit(add(add(mul(a, cuts - m - n), mul(b, m)), mul(c, n)));
				for (let m = 0; m < cuts; m++)
					for (let n = 0; n < cuts - m; n++) {
						out.push([at(m, n), at(m + 1, n), at(m, n + 1)]);
						if (m + n < cuts - 1) out.push([at(m + 1, n), at(m + 1, n + 1), at(m, n + 1)]);
					}
			}
	return out;
}

/**
 * A sprig's leaves (m): how long and wide one is, how far its tip stands off the
 * skin, and how wide the sprig fans (radians, leaf to leaf), all on a blob `on` metres
 * round: a bigger one has both more sprigs and bigger leaves, to be as well covered. A leaf is two
 * triangles on their own, so the cel shader inks it all round (render/city/ink):
 * that is the crown's detail in the shade, and its ragged edge against the sky.
 */
const LEAF = { long: 0.46, wide: 0.24, off: 0.17, fan: 0.75, on: 1.15 } as const;

/** The leaves standing off `blob`, spread evenly over it, their tips hanging outward and down. */
function sprigs(blob: Blob, fine: Fineness): Tri[] {
	const rnd = seeded(blob.seed + 7);
	const out: Tri[] = [];
	const big = blob.r / LEAF.on;
	const count = Math.round(fine.sprigs * big);
	for (let k = 0; k < count; k++) {
		const y = 1 - (2 * (k + 0.5)) / count;
		const a = k * Math.PI * (3 - Math.sqrt(5)) + rnd() * 0.5;
		const flat = Math.sqrt(1 - y * y);
		const way: V3 = [flat * Math.cos(a), y, flat * Math.sin(a)];
		// Down the skin, turned a little to one side.
		const fall = Math.abs(y) > 0.95 ? ([1, 0, 0] as V3) : ([0, -1, 0] as V3);
		const down = unit(sub(fall, mul(way, dot(fall, way))));
		const side = cross(way, down);
		const lean = (rnd() - 0.5) * 1.6;
		const size = Math.sqrt(big) * (0.8 + rnd() * 0.45);
		const foot = add(blob.at, mul(way, blob.skin(way)));
		for (let n = 0; n < fine.leaves; n++) {
			const turn = lean + (n - (fine.leaves - 1) / 2) * LEAF.fan;
			const to = add(mul(down, Math.cos(turn)), mul(side, Math.sin(turn)));
			const over = cross(way, to);
			const at = (along: number, across: number, off: number): V3 => {
				const flatly = add(foot, add(mul(to, along * size), mul(over, across * size)));
				// Off the skin where the leaf is, not where it grows: the blob falls away under it.
				const from = unit(sub(flatly, blob.at));
				return add(blob.at, mul(from, blob.skin(from) + off * size));
			};
			const root = at(0, 0, -0.02);
			const tip = at(LEAF.long, 0, LEAF.off);
			const [left, right] = [-1, 1].map((d) =>
				at(LEAF.long * 0.45, (d * LEAF.wide) / 2, LEAF.off * 0.45)
			) as [V3, V3];
			for (const p of [
				[root, right, tip],
				[root, tip, left]
			] as Tri['p'][])
				out.push({ p, mat: blob.mat, c: blob.c });
		}
	}
	return out;
}

/** A crown of blobs as clumps of leaves, less what is buried in another clump. */
function crown(blobs: readonly Blob[], fine: Fineness): Tri[] {
	const out: Tri[] = [];
	const faces = ball(fine.cuts);
	for (const blob of blobs) {
		const buried = (p: V3) =>
			blobs.some((o) => {
				if (o === blob) return false;
				const d = sub(p, o.at);
				return len(d) < 0.93 * o.skin(unit(d));
			});
		for (const f of faces) {
			const p = f.map((way) => add(blob.at, mul(way, blob.skin(way)))) as Tri['p'];
			if (!p.every(buried)) out.push({ p, mat: blob.mat, c: blob.c });
		}
		const leaves = sprigs(blob, fine);
		for (let k = 0; k < leaves.length; k += 2)
			if (![leaves[k]!, leaves[k + 1]!].some((t) => t.p.some(buried)))
				out.push(leaves[k]!, leaves[k + 1]!);
	}
	return out;
}

/** Sides of the pack's tubes, by how many corners a whole one has. */
const TUBE_SIDES: Readonly<Record<number, number>> = { 8: 4, 15: 5, 30: 6, 35: 7, 36: 6 };

interface Ring {
	readonly at: V3;
	readonly r: number;
}

/** A tube's rings, the thick end first. */
export function ringsOf(part: Part): Ring[] {
	const sides = TUBE_SIDES[part.points.length];
	if (!sides) throw new Error(`no tube of the pack's has ${part.points.length} corners`);
	let far: [V3, V3] = [part.points[0]!, part.points[0]!];
	for (const a of part.points)
		for (const b of part.points) if (len(sub(a, b)) > len(sub(...far))) far = [a, b];
	const along = unit(sub(far[1], far[0]));
	const sorted = [...part.points].sort((a, b) => dot(a, along) - dot(b, along));
	const rings: Ring[] = [];
	for (let k = 0; k < sorted.length; k += sides) {
		const ring = sorted.slice(k, k + sides);
		const at = mean(ring);
		rings.push({ at, r: ring.reduce((n, p) => n + len(sub(p, at)), 0) / sides });
	}
	return rings[0]!.r >= rings.at(-1)!.r ? rings : rings.reverse();
}

/** `rings` with `between` more laid between each two, on a smooth curve through them all. */
function smoothed(rings: readonly Ring[], between: number): Ring[] {
	const out: Ring[] = [];
	for (let k = 0; k < rings.length - 1; k++) {
		const [a, b] = [rings[k]!, rings[k + 1]!];
		const before = rings[k - 1]?.at ?? sub(mul(a.at, 2), b.at);
		const after = rings[k + 2]?.at ?? sub(mul(b.at, 2), a.at);
		for (let j = 0; j <= between; j++) {
			const t = j / (between + 1);
			const [t2, t3] = [t * t, t * t * t];
			out.push({
				at: [0, 1, 2].map(
					(i) =>
						0.5 *
						(2 * a.at[i]! +
							(b.at[i]! - before[i]!) * t +
							(2 * before[i]! - 5 * a.at[i]! + 4 * b.at[i]! - after[i]!) * t2 +
							(3 * a.at[i]! - before[i]! - 3 * b.at[i]! + after[i]!) * t3)
				) as V3,
				r: a.r + (b.r - a.r) * t
			});
		}
	}
	return [...out, rings.at(-1)!];
}

/** A trunk's foot: how far its roots spread (of its radius), over how high (m), and how many there are. */
const FOOT = { spread: 0.45, high: 0.55, roots: 5 } as const;
/** How deep the bark's furrows are, of a limb's radius. */
const FURROW = 0.2;
/** A birch's bark: how tall its bands of dark marks are (m), and the share of a band that is dark. */
const MARK = { tall: 0.06, share: 0.34 } as const;

interface Bark {
	readonly mat: string;
	readonly c: string;
	/** A birch's marks: its trunk is smooth. */
	readonly mark?: { readonly mat: string; readonly c: string };
}

/** A tube through `rings`, capped at both ends. */
function tube(
	along: readonly Ring[],
	sides: number,
	bark: Bark,
	rnd: () => number,
	foot: boolean
): Tri[] {
	// A birch's bands are rings of their own, so every face meets its neighbours corner to corner.
	const bands = new Set<number>();
	const rings = along.flatMap((ring, k) => {
		const next = along[k + 1];
		const tall = next ? len(sub(next.at, ring.at)) : 0;
		if (!bark.mark || !next || tall < 3 * MARK.tall) return [ring];
		const from = 0.15 + rnd() * (0.7 - MARK.tall / tall);
		const at = (t: number): Ring => ({
			at: add(ring.at, mul(sub(next.at, ring.at), t)),
			r: ring.r + (next.r - ring.r) * t
		});
		return [ring, at(from), at(from + MARK.tall / tall)];
	});
	rings.forEach((ring, k) => {
		const next = rings[k + 1];
		if (bark.mark && next && len(sub(next.at, ring.at)) < 1.5 * MARK.tall) bands.add(k);
	});
	const furrows = Array.from({ length: sides }, () => (bark.mark ? 0 : rnd() < 0.45 ? 1 : 0));
	const roots = rnd() * Math.PI * 2;
	let across: V3 = [1, 0, 0];
	const hoops = rings.map((ring, k) => {
		const way = unit(
			sub(rings[Math.min(k + 1, rings.length - 1)]!.at, rings[Math.max(k - 1, 0)]!.at)
		);
		// Carried along the tube, so it never twists.
		across = unit(sub(across, mul(way, dot(across, way))));
		if (len(across) < 0.5) across = unit(cross(way, [0, 0, 1]));
		const other = cross(way, across);
		const low = foot ? Math.max(0, 1 - (ring.at[1] - rings[0]!.at[1]) / FOOT.high) : 0;
		return Array.from({ length: sides }, (_, s): V3 => {
			const a = (2 * Math.PI * s) / sides;
			const root = 0.5 + 0.5 * Math.cos(FOOT.roots * a + roots);
			const r =
				ring.r *
				(1.02 - FURROW * furrows[s]! * (0.8 + 0.2 * rnd())) *
				(1 + FOOT.spread * low * low * root);
			return add(ring.at, add(mul(across, r * Math.cos(a)), mul(other, r * Math.sin(a))));
		});
	});
	const out: Tri[] = [];
	const put = (a: V3, b: V3, c: V3, of: { mat: string; c: string }) =>
		out.push({ p: [a, b, c], mat: of.mat, c: of.c });
	const quad = (a: V3, b: V3, c: V3, d: V3, of: { mat: string; c: string }) => {
		put(a, b, c, of);
		put(a, c, d, of);
	};
	for (let k = 0; k < hoops.length - 1; k++) {
		const [lo, hi] = [hoops[k]!, hoops[k + 1]!];
		for (let s = 0; s < sides; s++) {
			const n = (s + 1) % sides;
			const dark = bands.has(k) && rnd() < MARK.share;
			quad(lo[s]!, lo[n]!, hi[n]!, hi[s]!, dark ? bark.mark! : bark);
		}
	}
	for (let s = 1; s < sides - 1; s++) {
		put(hoops[0]![0]!, hoops[0]![s + 1]!, hoops[0]![s]!, bark);
		put(hoops.at(-1)![0]!, hoops.at(-1)![s]!, hoops.at(-1)![s + 1]!, bark);
	}
	return out;
}

/** The lowest and highest of `tris` on each axis. */
function reachOf(tris: readonly Tri[]): { lo: V3; hi: V3 } {
	const lo: V3 = [Infinity, Infinity, Infinity];
	const hi: V3 = [-Infinity, -Infinity, -Infinity];
	for (const t of tris)
		for (const p of t.p)
			for (const i of [0, 1, 2] as const) {
				lo[i] = Math.min(lo[i], p[i]);
				hi[i] = Math.max(hi[i], p[i]);
			}
	return { lo, hi };
}

/** `tris` stretched about the foot of the trunk until they reach exactly as far as `pack`: spacing, birds and shadows go by its size. */
function sizedAs(tris: readonly Tri[], pack: readonly Tri[]): Tri[] {
	const [is, want] = [reachOf(tris), reachOf(pack)];
	const to = (v: number, i: 0 | 1 | 2) =>
		v * (v > 0 ? want.hi[i] / is.hi[i] : want.lo[i] / is.lo[i]);
	return tris.map((t) => ({
		...t,
		p: t.p.map((p): V3 => [to(p[0], 0), to(p[1], 1), to(p[2], 2)]) as Tri['p']
	}));
}

const isLeaf = (mat: string) => mat.startsWith('NB_Leaf') || mat.startsWith('NB_DryBush');
const isMark = (mat: string) => mat === 'NB_BirchMark';

/** The pack's tree, `pack`, as fine as `fine`. */
export function finerTree(pack: readonly Tri[], fine: Fineness, seed: number): Tri[] {
	const blobs = partsOf(pack.filter((t) => isLeaf(t.mat))).map((p, k) => {
		if (p.points.length !== 12) throw new Error(`a leaf blob has ${p.points.length} corners`);
		return blobOf(p, seed * 1009 + k);
	});
	const wood = pack.filter((t) => !isLeaf(t.mat));
	const dark = wood.find((t) => isMark(t.mat));
	const out = crown(blobs, fine);
	partsOf(wood).forEach((part, k) => {
		const plain = part.tris.find((t) => !isMark(t.mat))!;
		const trunk = k === 0;
		out.push(
			...tube(
				smoothed(ringsOf(part), trunk ? fine.trunkRings : fine.limbRings),
				trunk ? fine.trunk : fine.limb,
				{ mat: plain.mat, c: plain.c, ...(dark && trunk ? { mark: dark } : {}) },
				seeded(seed * 2003 + k),
				trunk
			)
		);
	});
	return sizedAs(out, pack);
}
