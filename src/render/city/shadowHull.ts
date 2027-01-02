// What casts the city's shadows (#334): not the buildings as drawn, but their
// massing, boxes and prisms with no windows, no ink and no roof clutter, a few
// hundred triangles for a block that is thousands in the main pass. The shadow
// map sees a silhouette from far off, and a hull standing a hand's breadth
// inside the wall leaves the real facade in front of it as the light sees it,
// so a lit wall never shadows itself (no acne to bias away).
//
// Engine-free, so the counts and the bounds are testable in node. Cut into a
// grid of tiles, each its own mesh, so a pass draws only the ones the light's
// box can see.
import { ownersOf } from '../../core/city/ruin';
import type { CityLayout, Part, Rect } from '../../core/city/layout';
import { builtOf, localeOf } from '../../core/world/locale';
import { facesOver } from './land';
import { levelsOf } from '../../core/city/levels';
import { depotsOf } from '../../core/depot/depots';
import { depotMast, mastRing } from '../../core/depot/mast';

/** Metres the hull stands in from the wall it stands for, and below the roof. */
export const INSET = 0.25;
const SIDES = 8;

export const HULL_TILES_X = 8;
export const HULL_TILES_Z = 6;

export interface HullTile {
	readonly positions: Float32Array;
	readonly indices: Uint32Array;
	/** Axis-aligned bounds of the tile's hull: min x, y, z then max x, y, z. */
	readonly bounds: readonly [number, number, number, number, number, number];
	/** Each building's run of `indices` (#454: a fallen one casts no shadow). */
	readonly buildings: readonly {
		readonly id: number;
		readonly start: number;
		readonly count: number;
	}[];
}

class Soup {
	readonly p: number[] = [];
	readonly i: number[] = [];
	readonly owned: { id: number; start: number; count: number }[] = [];
	readonly b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
	vertex(x: number, y: number, z: number): number {
		const b = this.b;
		if (x < b[0]!) b[0] = x;
		if (y < b[1]!) b[1] = y;
		if (z < b[2]!) b[2] = z;
		if (x > b[3]!) b[3] = x;
		if (y > b[4]!) b[4] = y;
		if (z > b[5]!) b[5] = z;
		this.p.push(x, y, z);
		return this.p.length / 3 - 1;
	}
	tri(a: number, b: number, c: number) {
		this.i.push(a, b, c);
	}
	/** A prism of `ring` (x, z pairs) from y0 to y1, capped. */
	prism(ring: readonly (readonly [number, number])[], y0: number, y1: number) {
		const n = ring.length;
		const lo = ring.map(([x, z]) => this.vertex(x, y0, z));
		const hi = ring.map(([x, z]) => this.vertex(x, y1, z));
		for (let k = 0; k < n; k++) {
			const j = (k + 1) % n;
			this.tri(lo[k]!, lo[j]!, hi[j]!);
			this.tri(lo[k]!, hi[j]!, hi[k]!);
		}
		for (let k = 1; k + 1 < n; k++) {
			this.tri(hi[0]!, hi[k]!, hi[k + 1]!);
			this.tri(lo[0]!, lo[k + 1]!, lo[k]!);
		}
	}
	/** A convex solid by its faces, sunk `by` m so the drawn one never shadows itself. */
	faces(rings: readonly (readonly (readonly [number, number, number])[])[], by: number) {
		for (const ring of rings) {
			const at = ring.map(([x, y, z]) => this.vertex(x, y - by, z));
			for (let k = 1; k + 1 < at.length; k++) this.tri(at[0]!, at[k]!, at[k + 1]!);
		}
	}
	tile(): HullTile | null {
		if (!this.i.length) return null;
		return {
			positions: Float32Array.from(this.p),
			indices: Uint32Array.from(this.i),
			bounds: this.b as unknown as HullTile['bounds'],
			buildings: this.owned
		};
	}
}

const rectRing = (x0: number, x1: number, z0: number, z1: number): [number, number][] => [
	[x0, z0],
	[x1, z0],
	[x1, z1],
	[x0, z1]
];

/** The part's footprint as a ring, pulled in by INSET (clamped on thin ruin walls so they never invert). */
function ringOf(p: Part): [number, number][] {
	const ix = Math.min(INSET, (p.x1 - p.x0) * 0.2),
		iz = Math.min(INSET, (p.z1 - p.z0) * 0.2);
	const x0 = p.x0 + ix,
		x1 = p.x1 - ix,
		z0 = p.z0 + iz,
		z1 = p.z1 - iz;
	if (p.shape === 'cylinder') {
		const cx = (x0 + x1) / 2,
			cz = (z0 + z1) / 2,
			rx = (x1 - x0) / 2,
			rz = (z1 - z0) / 2;
		return Array.from({ length: SIDES }, (_, k) => {
			const a = ((k + 0.5) / SIDES) * Math.PI * 2;
			return [cx + Math.cos(a) * rx, cz + Math.sin(a) * rz] as [number, number];
		});
	}
	return rectRing(x0, x1, z0, z1);
}

/** The height a part's hull stops at: a wedge to its low edge, anything else under its roof. */
function topOf(p: Part): number {
	const drop = p.shape === 'wedge' && p.slope ? p.slope.drop : 0;
	const iy = Math.min(INSET * 0.5, (p.y1 - p.y0 - drop) * 0.2);
	return p.y1 - drop - Math.max(0, iy);
}

const tileIndex = (g: Rect, x: number, z: number): number => {
	const i = Math.min(
		HULL_TILES_X - 1,
		Math.max(0, Math.floor(((x - g.x0) / (g.x1 - g.x0)) * HULL_TILES_X))
	);
	const k = Math.min(
		HULL_TILES_Z - 1,
		Math.max(0, Math.floor(((z - g.z0) / (g.z1 - g.z0)) * HULL_TILES_Z))
	);
	return i * HULL_TILES_Z + k;
};

/**
 * The hull of every building, the highway, the footbridges and the raised
 * blocks; and each depot's comms mast (#1617), unless `masts` is false, as a
 * plain three-sided prism its lattice's width, with its depot's run so it goes
 * when the depot falls.
 */
export function shadowHulls(layout: CityLayout, masts = true): HullTile[] {
	const tiles = Array.from({ length: HULL_TILES_X * HULL_TILES_Z }, () => new Soup());
	const ground = builtOf(localeOf(layout));
	const at = (x: number, z: number) => tiles[tileIndex(ground, x, z)]!;
	const mid = (r: Rect) => at((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
	const mastOf = new Map(
		masts
			? depotsOf(layout).map((d) => {
					const top = Math.max(...layout.buildings[d.building]!.parts.map((p) => p.y1));
					return [d.building, depotMast(d, top)] as const;
				})
			: []
	);

	layout.buildings.forEach((b, id) => {
		const soup = mid(b.lot);
		const start = soup.i.length;
		for (const p of b.parts) {
			const top = topOf(p);
			if (top > p.y0) soup.prism(ringOf(p), p.y0, top);
		}
		const m = mastOf.get(id);
		// The lattice's mean width, to its head: thin enough that the pole needs none.
		if (m) soup.prism(mastRing(m, 0.5), m.y, m.head);
		if (soup.i.length > start) soup.owned.push({ id, start, count: soup.i.length - start });
	});
	// A footbridge is in the run of both the buildings it joins (#4221): its shadow goes with either.
	const owners = ownersOf(layout);
	for (const b of layout.bridges) {
		const soup = mid(b);
		const start = soup.i.length;
		soup.prism(rectRing(b.x0, b.x1, b.z0, b.z1), b.y - 1.2, b.y);
		for (const id of owners.bridge(b)) soup.owned.push({ id, start, count: soup.i.length - start });
	}
	const hw = layout.highway;
	if (hw) {
		const w = hw.width / 2;
		const turn = (yaw: number, x: number, z: number, lx: number, lz: number): [number, number] => {
			const c = Math.cos(yaw),
				s = Math.sin(yaw);
			return [x + lx * c + lz * s, z - lx * s + lz * c];
		};
		for (const s of hw.spans) {
			const l = s.length / 2;
			const ring = (
				[
					[-w, -l],
					[w, -l],
					[w, l],
					[-w, l]
				] as const
			).map(([lx, lz]) => turn(s.yaw, s.x, s.z, lx, lz));
			at(s.x, s.z).prism(ring, hw.y - hw.depth, hw.y);
		}
		const under = hw.y - hw.depth;
		for (const p of hw.pylons)
			at(p.x, p.z).prism(rectRing(p.x - 1.5, p.x + 1.5, p.z - 1.5, p.z + 1.5), 0, under);
	}
	for (const t of levelsOf(layout).terraces)
		if (t.kind === 'district') mid(t).prism(rectRing(t.x0, t.x1, t.z0, t.z1), 0, t.y - INSET);
	// An open place's old rubble (#2891), and the rim round the hive (#4529). Its dunes are too low to throw a shadow at any sun it has.
	for (const m of layout.land ?? [])
		if (m.kind === 'heap' || m.kind === 'chunk' || m.kind === 'crater')
			at(m.box.center.x, m.box.center.z).faces(facesOver(m.box), INSET);
	return tiles.flatMap((t) => t.tile() ?? []);
}
