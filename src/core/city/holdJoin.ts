/**
 * The hold's wall base and its end doors in plated, vented, piped detail
 * (#1217, the city upgrade's slice N8, spec section G). #670 dressed the
 * hold's walls with procedural pipes, structure and power gear, drawn into the
 * hold's mesh, and #863 set a closed door where each road meets a wall. Where
 * the pilot and a Guardian see the wall up close, at those doors and along the
 * perimeter street, it was plain. Here EH98's Hard-Surface Kitbash parts,
 * placed large, give that join a warship's plating:
 *
 *  - a skirt of armour plates along the foot of every wall (`holdWalls()`), 6 m
 *    wide and 3 m tall, a vented one now and then, round whatever #670 stood
 *    there already;
 *  - beside each end door's jambs, columns of plates, louvres, radiators and
 *    greeble blocks up the wall to about 18 m, tallest by the jamb and
 *    stepping down away from it;
 *  - over each door's lintel two long pistons, the door's machinery, then a
 *    row of greeble blocks and the Utilities pack's flanged pipe across.
 *
 * Nothing here is solid: every piece stands at most `HOLD_JOIN.deep` off the
 * wall, and less than `HOLD_JOIN.footDepth` within a pilot's height of the
 * ground, so it is relief, as #670's hatches and junction boxes are. The
 * switch is a `view` one.
 *
 * Seeded on its own stream (`seed * 59 + 1217`): the city and #670's dressing
 * are the same with it on or off. Engine-free: render/city/holdJoinView
 * instances the placements (the `holdjoin` kit).
 *
 * Standard; `?holdjoin=off` (Options > Experimental > Hold wall base) the
 * plain wall. Every size, share and colour is a silhouettes / colour-lighting
 * guess, not yet seen by David (Taste.md).
 */
import { seeded } from '../breach/random';
import type { Placement } from './dressing';
import { END_DOOR, endDoors, frameOf, type EndDoor } from './endDoors';
import { holdWalls, keepClear, onWall, type HoldDress, type WallRun } from './holdDress';
import { itemSize, itemTriangles, packPose, type HoldJoinItem, type ItemRef } from './kits';
import type { CityLayout } from './layout';
import { groundAt } from './levels';

/** Guesses, not yet seen by David (Taste.md: silhouettes, colour-lighting). */
export const HOLD_JOIN = {
	/** The Kitbash parts beside a door: a 1 m panel becomes a 6 m plate. */
	scale: 6,
	/** The pistons over a lintel: 7.7 m long. */
	pistonScale: 8,
	/** The pipe across a lintel: 1.5 m across. */
	pipeScale: 3,
	/** Its 6 m lengths drawn out this far, so a frame takes two or three. */
	pipeStretch: 2.5,
	/** The skirt: plates `scale` tall, `stretch` times as wide, `depth` off the wall. */
	skirt: { scale: 3, stretch: 2, depth: 0.3, vented: 0.1 },
	/** A door's columns: each `cell` wide, `gap` off its jamb; levels per column from the jamb out. */
	cell: 6,
	gap: 0.4,
	columns: [3, 2] as readonly number[],
	lowColumns: [2, 1] as readonly number[],
	/** Nothing stands further off the wall than this; within `footHeight` of the ground, `footDepth`. */
	deep: 1,
	footDepth: 0.4,
	footHeight: 3.2,
	/** Triangles one door's frame may draw: three doors in reach (budget.ts 120 m) and the skirt stay under the slice's 10,000. */
	doorTriangles: 3000,
	lowDoorTriangles: 1400
} as const;

/** The slice's line (the spec, N8): triangles in reach of the worst eye. */
export const HOLD_JOIN_BUDGET = { desktop: 10_000, lowPower: 5_000 } as const;

/** Holdjoin pieces are view-only (`?holdjoin=off` changes nothing the sim reads). */
export interface JoinPiece {
	readonly wall: number;
	/** Along the wall, up, and off its face, metres. */
	readonly s0: number;
	readonly s1: number;
	readonly y0: number;
	readonly y1: number;
	readonly depth: number;
	readonly placement: Placement;
}

export interface HoldJoinOptions {
	readonly lowPower: boolean;
	/** The end doors are drawn (#863, `?enddoors=off`): only then are they framed. */
	readonly endDoors?: boolean;
}

const ref = (item: HoldJoinItem): ItemRef => `holdjoin/${item}`;
/** The yaw that turns a piece's +z onto a plan direction, and the one that turns its +x onto it. */
const yawTo = (x: number, z: number) => Math.atan2(x, z);
const yawAlong = (x: number, z: number) => Math.atan2(-z, x);

type Rnd = () => number;
const pick = <T>(rnd: Rnd, items: readonly T[]): T => items[Math.floor(rnd() * items.length)]!;

/** A stretch of a wall already taken, `s0..s1` along it and `y0..y1` up. */
interface Taken {
	readonly s0: number;
	readonly s1: number;
	readonly y0: number;
	readonly y1: number;
}

const overlaps = (a: Taken, b: Taken) => a.s1 > b.s0 && a.s0 < b.s1 && a.y1 > b.y0 && a.y0 < b.y1;

/**
 * Every wall's no-go stretches: #670's keeps (the corners, the pilasters, the
 * way in, the tram's ends) but the highway's (its door's frame stands there
 * now), #670's own pieces and every end door's frame.
 */
function takenOf(
	layout: CityLayout,
	walls: readonly WallRun[],
	dress: HoldDress | null,
	doors: readonly EndDoor[]
): Taken[][] {
	const out: Taken[][] = keepClear(layout, walls).map((keep) =>
		keep.filter((k) => !k.highway).map((k) => ({ s0: k.s0, s1: k.s1, y0: k.y0, y1: k.y1 }))
	);
	if (dress) {
		for (const b of dress.wallBoxes)
			out[b.wall]?.push({ s0: b.s0 - 0.5, s1: b.s1 + 0.5, y0: b.y0 - 0.5, y1: b.y1 + 0.5 });
		for (const p of dress.wallPipes)
			out[p.wall]?.push({
				s0: p.s0 - p.r - 0.5,
				s1: p.s1 + p.r + 0.5,
				y0: (p.upright ? p.y0 : p.y0 - p.r) - 0.5,
				y1: (p.upright ? p.y1 : p.y0 + p.r) + 0.5
			});
		for (const p of dress.posts)
			out[p.wall]?.push({ s0: p.s - p.r - 0.5, s1: p.s + p.r + 0.5, y0: p.y0, y1: p.y1 });
	}
	for (const d of doors) {
		const { a0, a1 } = frameOf(walls[d.wall]!, d);
		out[d.wall]?.push({
			s0: a0 - 0.2,
			s1: a1 + 0.2,
			y0: d.y0 - d.foot - 0.2,
			y1: d.y1 + END_DOOR.lintel + 0.2
		});
	}
	return out;
}

/**
 * The join's pieces for `layout`'s hold: the same seed, the same join. `dress`
 * is #670's dressing as drawn (null with `?holddress=off`), so nothing here
 * stands in it.
 */
export function holdJoin(
	layout: CityLayout,
	dress: HoldDress | null,
	{ lowPower, endDoors: sealed = true }: HoldJoinOptions
): JoinPiece[] {
	const rnd = seeded((layout.seed * 59 + 1217) >>> 0);
	const t = HOLD_JOIN;
	const walls = dress?.walls ?? holdWalls(layout.hull);
	const doors = sealed ? endDoors(layout, walls) : [];
	const taken = takenOf(layout, walls, dress, doors);
	const out: JoinPiece[] = [];
	const free = (wi: number, r: Taken) =>
		r.s0 >= 0 && r.s1 <= walls[wi]!.length && taken[wi]!.every((k) => !overlaps(k, r));
	const footOf = (w: WallRun, s: number) => {
		const p = onWall(w, s, 3);
		return groundAt(layout, p.x, p.z);
	};
	/** Level ground along `s0..s1` at the foot of the wall, or null. */
	const levelFoot = (w: WallRun, s0: number, s1: number): number | null => {
		const ys = [s0 + 0.3, (s0 + s1) / 2, s1 - 0.3].map((s) => footOf(w, s));
		return ys.every((y) => Math.abs(y - ys[0]!) < 0.05) ? ys[0]! : null;
	};

	/**
	 * A Kitbash part (lying on y = 0, facing +y, centred on x and z) stood on
	 * wall `wi`, its middle `s` along and `y` up: tipped up to face the hold.
	 * `depth` caps how far it stands off the face (`tall` squashes it).
	 */
	const part = (
		wi: number,
		item: HoldJoinItem,
		s: number,
		y: number,
		scale: number,
		{ stretch = 1, depth = Infinity }: { stretch?: number; depth?: number } = {}
	): JoinPiece => {
		const w = walls[wi]!;
		const [sx, sy, sz] = itemSize(ref(item));
		const half = (sx * scale * stretch) / 2;
		const h = (sz * scale) / 2;
		const full = sy * scale;
		const d = Math.min(full, depth, t.deep);
		const p = onWall(w, s, 0.02);
		return {
			wall: wi,
			s0: s - half,
			s1: s + half,
			y0: y - h,
			y1: y + h,
			depth: d + 0.02,
			placement: {
				item: ref(item),
				x: p.x,
				y,
				z: p.z,
				yaw: yawTo(w.inward.x, w.inward.z),
				scale,
				...(stretch !== 1 ? { stretch } : {}),
				...(d < full - 1e-9 ? { tall: d / full } : {}),
				tip: Math.PI / 2,
				prop: -1
			}
		};
	};
	/** The piston, its pivot at `s`: it runs from there along the wall (+s), 0.03 of its length behind. */
	const piston = (wi: number, s: number, y: number): JoinPiece => {
		const w = walls[wi]!;
		const k = t.pistonScale;
		const p = onWall(w, s, 0.02);
		const full = 0.123 * k;
		const d = Math.min(full, t.deep);
		return {
			wall: wi,
			s0: s - 0.03 * k,
			s1: s + 0.93 * k,
			y0: y - 0.048 * k,
			y1: y + 0.048 * k,
			depth: d + 0.02,
			placement: {
				item: ref('piston'),
				x: p.x,
				y,
				z: p.z,
				// Facing the room and run along +s by the pack's frame: drawn there, turned about (#1332).
				...packPose(yawTo(w.inward.x, w.inward.z), Math.PI / 2, 'z'),
				scale: k,
				...(d < full - 1e-9 ? { tall: d / full } : {}),
				prop: -1
			}
		};
	};
	/** The flanged pipe along wall `wi` from `s0` to `s1`, its axis at `y`: lengths stretched to fit. */
	const pipe = (wi: number, s0: number, s1: number, y: number): JoinPiece[] => {
		const w = walls[wi]!;
		const k = t.pipeScale;
		const length = 2 * k;
		const r = 0.255 * k;
		// Long lengths, each a bay of the frame: their flanges mark the joins.
		const n = Math.max(1, Math.round((s1 - s0) / (length * t.pipeStretch)));
		const each = (s1 - s0) / n;
		return Array.from({ length: n }, (_, i) => {
			const s = s0 + each * i;
			const p = onWall(w, s, r + 0.05);
			return {
				wall: wi,
				s0: s,
				s1: s + each,
				y0: y - r,
				y1: y + r,
				depth: 2 * r + 0.05,
				placement: {
					item: ref('pipe'),
					x: p.x,
					y,
					z: p.z,
					// Along +s from `s` by the pack's frame: drawn there, turned about (#1332).
					yaw: packPose(yawAlong(w.along.x, w.along.z), 0, 'z').yaw,
					scale: k,
					stretch: each / length,
					prop: -1
				}
			};
		});
	};
	const depthAt = (y0: number, foot: number) => (y0 - foot < t.footHeight ? t.footDepth : t.deep);

	// ---- Each end door's frame: columns beside its jambs, pistons, greebles and a pipe over its lintel.
	const doorSpans: Taken[][] = walls.map(() => []);
	for (const d of doors) {
		const wi = d.wall;
		const w = walls[wi]!;
		const { a0, a1 } = frameOf(w, d);
		const base = d.y0;
		const top = d.y1 + END_DOOR.lintel;
		const c = (a0 + a1) / 2;
		const levels = lowPower ? t.lowColumns : t.columns;
		// Groups, cheapest to lose last: the jamb columns' foot, then the rest of them, the pipe, the greebles.
		const groups: Record<'core' | 'more' | 'greebles' | 'pipe', JoinPiece[]> = {
			core: [],
			more: [],
			greebles: [],
			pipe: []
		};
		const claim = (g: keyof typeof groups, p: JoinPiece) => {
			if (!free(wi, p) || Object.values(groups).some((ps) => ps.some((q) => overlaps(q, p))))
				return false;
			groups[g].push(p);
			return true;
		};
		for (const side of [-1, 1] as const) {
			levels.forEach((n, k) => {
				const s = side < 0 ? a0 - t.gap - t.cell * (k + 0.5) : a1 + t.gap + t.cell * (k + 0.5);
				// On the ground, the column stands only on level street; beside the highway's deck it hangs on the wall.
				if (d.road !== 'highway') {
					const foot = levelFoot(w, s - t.cell / 2, s + t.cell / 2);
					if (foot === null || Math.abs(foot - base) > 0.05) return;
				}
				for (let lv = 0; lv < n; lv++) {
					const y0 = base + t.cell * lv;
					const options: readonly HoldJoinItem[] =
						lv === 0
							? ['plate-b', 'plate', 'plate-vented']
							: lv === 1
								? ['louvre', 'radiator', 'plate-vented', 'louvre']
								: ['greeble', 'plate', 'plate-b'];
					const item = pick(rnd, options);
					const p = part(wi, item, s, y0 + t.cell / 2, t.scale, {
						depth: depthAt(y0, d.road === 'highway' ? base - 10 : base)
					});
					claim(k === 0 && lv < 2 ? 'core' : 'more', p);
				}
			});
		}
		// Over the lintel: two pistons meeting near the middle, the door's machinery.
		const py = top + 0.6 + 0.048 * t.pistonScale;
		// Where #670's pipes climb from the lintel, each steps out to its jamb.
		const k = t.pistonScale;
		if (!claim('core', piston(wi, c - 0.6 - 0.93 * k, py)))
			claim('core', piston(wi, a0 + 0.3 + 0.03 * k, py));
		if (!claim('core', piston(wi, c + 0.6 + 0.03 * k, py)))
			claim('core', piston(wi, a1 - 0.3 - 0.93 * k, py));
		// A row of greeble blocks over them, then the pipe across the frame.
		const gh = 0.3 * t.scale;
		const gy = py + 0.048 * t.pistonScale + 0.5 + gh / 2;
		if (!lowPower) {
			const spread = (a1 - a0) / 2 - 0.2 * t.scale - 0.6;
			for (const k of [-1, 1])
				claim(
					'greebles',
					part(wi, 'greeble', c + k * spread * pick(rnd, [0.7, 0.85, 1]), gy, t.scale)
				);
			const r = 0.255 * t.pipeScale;
			const pieces = pipe(wi, a0, a1, gy + gh / 2 + 0.5 + r);
			if (pieces.every((p) => free(wi, p))) groups.pipe.push(...pieces);
		}
		// The fullest frame under the cap: the greebles, the pipe, then the outer columns go.
		const cap = lowPower ? t.lowDoorTriangles : t.doorTriangles;
		const order = ['core', 'more', 'pipe', 'greebles'] as const;
		const sum = (ps: readonly JoinPiece[]) =>
			ps.reduce((n, p) => n + itemTriangles(p.placement.item), 0);
		let keep = order.length;
		while (keep > 1 && sum(order.slice(0, keep).flatMap((g) => groups[g])) > cap) keep--;
		const kept = order.slice(0, keep).flatMap((g) => groups[g]);
		// The core alone over the cap: the outer pieces go, nearest the jamb kept.
		while (kept.length && sum(kept) > cap) kept.pop();
		out.push(...kept);
		// The skirt keeps off the door's whole frame, its columns' reach either side.
		const reach = t.gap + t.cell * (levels[0] ? levels.length : 0) + 0.5;
		doorSpans[wi]!.push({ s0: a0 - reach, s1: a1 + reach, y0: -Infinity, y1: Infinity });
	}

	// ---- The skirt: plates along the foot of every wall, round what stands there.
	const sk = t.skirt;
	const width = sk.scale * sk.stretch;
	walls.forEach((w, wi) => {
		for (let s0 = 0; s0 + width <= w.length; s0 += width) {
			const s1 = s0 + width;
			const vented = !lowPower && rnd() < sk.vented;
			const foot = levelFoot(w, s0, s1);
			if (foot === null) continue;
			const r: Taken = { s0, s1, y0: foot, y1: foot + sk.scale };
			if (!free(wi, r) || doorSpans[wi]!.some((k) => overlaps(k, r))) continue;
			out.push(
				part(wi, vented ? 'plate-vented' : 'plate', (s0 + s1) / 2, foot + sk.scale / 2, sk.scale, {
					stretch: sk.stretch,
					depth: sk.depth
				})
			);
		}
	});
	return out;
}

/** The pieces' placements, as the kit draws them. */
export function holdJoinPlacements(pieces: readonly JoinPiece[]): Placement[] {
	return pieces.map((p) => p.placement);
}

/** Triangles drawn within reach of an eye at `(x, y, z)`: `reach` metres, the kit's (core/city/budget). */
export function holdJoinTrianglesNear(
	pieces: readonly JoinPiece[],
	x: number,
	y: number,
	z: number,
	reach: number
): number {
	let n = 0;
	for (const { placement: p } of pieces)
		if ((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < reach * reach)
			n += itemTriangles(p.item);
	return n;
}
