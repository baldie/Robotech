/**
 * The facade relief reacts to damage (#1291, the city upgrade's slice 6, the
 * "get better" half; standard since David's verdict on #1385). The relief (core/city/relief, core/city/towerRelief) used to
 * stand clean on its wall until the building fell, then vanish at once. Now,
 * by the building's ruin stage (core/city/ruin):
 *
 *   wounded   every piece chars (the prop shader's `burnt`, as the trees') and
 *             a seeded third of its balconies and shopfronts hang tipped off
 *             the wall, pivoting on their back foot (the `tip` pose,
 *             dressing.ts Placement);
 *   rumbling  every piece rattles a few centimetres on plan as the shell sheds
 *             its dust;
 *   fallen    every piece shudders and sinks with the shell (`sinkPose`, the
 *             very offset the shell's own mesh moves by), and is gone with the
 *             rubble; up to four of its small pieces (heads, sills, ledges,
 *             balconies) then lie tipped on the heap (`rubbleDebris`), inside
 *             what the rubble left unspent of the building's own triangles.
 *
 * And a round or a blast at a shopfront tears its cloth (`ReliefDamage`): the
 * shopfront is swapped for `relief/torn`, a bare fascia with rags hanging off
 * it, 20 triangles. Torn stays torn for the run.
 *
 * Cover is unchanged: relief has no collision, by design (one collision
 * truth). Nothing here moves a box, a street, a lot or a pickup.
 *
 * Engine-free and pure: the poses are functions of the piece, the building's
 * stage and the ruins' clock; the tears are the run's, stepped on the fixed
 * tick with the ruins (core/city/ruinSim). Every draw is on its own stream
 * (`seed * k + 1291`). render/city/reliefView only reads.
 */
import { seeded } from '../breach/random';
import type { Vec3 } from '../math';
import type { Placement } from './dressing';
import { itemSize, itemTriangles, type ItemRef } from './kits';
import type { CityLayout } from './layout';
import type { ReliefKind, ReliefPiece } from './relief';
import { pileRectAt, sinkPose, type RubbleShape, type RuinStage } from './ruin';

/** The tuning, one place. Silhouettes and pacing guesses, not yet seen by David (Taste.md). */
export const RELIEF_RUIN = {
	/** Share of a wounded building's balconies and shopfronts that hang tipped. */
	hangShare: 1 / 3,
	/** How far each hangs, radians about the wall's line through its back foot, its front dropping. */
	hang: { balcony: 0.38, shop: 0.2 } as Readonly<Partial<Record<ReliefKind, number>>>,
	/** Each hanging piece varies by up to this share of its angle, so no two hang alike. */
	hangSpread: 0.35,
	/** The char by stage: 0 clean, 1 burnt black (the prop shader's CHAR). Colour-lighting guess. */
	char: { standing: 0, wounded: 0.5, rumbling: 0.62, fallen: 0.7 } satisfies Record<
		RuinStage,
		number
	>,
	/** Its rattle while the building rumbles: metres on plan, at these rates (Hz). */
	rattle: { amp: 0.035, hz: [6.1, 7.9] as const },
	/** Metres from a hit to a shopfront's box that still tears it, by cause. */
	tear: { round: 0.6, missile: 4, dumbfire: 14, slam: 2.5 } as Readonly<Record<string, number>>,
	/** The rubble's kit debris: at most this many pieces, of these kinds, none longer than this (m). */
	debris: {
		most: 4,
		kinds: ['balcony', 'head', 'sill', 'ledge'] as readonly ReliefKind[],
		longest: 2.6
	}
} as const;

/** The torn shopfront's item: a bare fascia and rags, built in core/city/relief reliefGeometry. */
export const TORN = 'relief/torn' as const satisfies ItemRef;

/** The torn item's triangles: the spec's cap is 20. */
export const TORN_TRIANGLES = 20;

/**
 * The most triangles a heap's kit debris spends: four of the largest debris
 * item (the balcony, 24). It takes only what the rubble left unspent of the
 * building's own (render/city/index CityRuins debrisRoom), so a small shop's
 * heap gets fewer pieces, or none.
 */
export const DEBRIS_RESERVE = 4 * 24;

/** Where a building is in its fall, as the relief reads it: the ruins' stage and clock. */
export interface ReliefRuinState {
	readonly stage: RuinStage;
	/** Seconds into its rumble, or null. */
	readonly rumbleT: number | null;
	/** Seconds into its sink, or null: fallen with no sink is settled, rubble. */
	readonly sinkT: number | null;
	/** Its height, ground to top, and its ruin's seed (RubbleShape seed), for `sinkPose`. */
	readonly tall: number;
	readonly seed: number;
}

/** A piece's own number, 0..1, from where it stands: the same piece the same every run. */
export function pieceDraw(citySeed: number, piece: ReliefPiece, salt = 0): number {
	const h =
		(citySeed * 7919 +
			piece.building * 104729 +
			piece.part * 15485863 +
			piece.face * 2750159 +
			Math.round(piece.along[0] * 100) * 31 +
			Math.round(piece.up[0] * 100) * 131 +
			salt * 613 +
			1291) >>>
		0;
	return seeded(h % 2147483647)();
}

/** The angle a piece hangs at once its building is badly hurt, or 0: a seeded third of balconies and shopfronts. */
export function hangOf(citySeed: number, piece: ReliefPiece): number {
	const angle = RELIEF_RUIN.hang[piece.kind];
	if (!angle) return 0;
	if (pieceDraw(citySeed, piece) >= RELIEF_RUIN.hangShare) return 0;
	return angle * (1 - RELIEF_RUIN.hangSpread * pieceDraw(citySeed, piece, 1));
}

/**
 * A placement turned `tip` about the wall's line through its back foot: its
 * front drops, its back stays on the wall, nothing goes into the wall. A kit
 * piece stands centred on its origin in depth, a procedural one on its back.
 */
export function hungPlacement(piece: ReliefPiece, tip: number): Placement {
	const p = piece.placement;
	if (!tip) return p;
	// The back foot, in metres from its origin: half its depth behind, for a centred piece.
	const centred = piece.kind === 'balcony' || piece.kind === 'shop';
	const h = centred ? piece.depth / 2 : 0;
	const c = Math.cos(tip),
		s = Math.sin(tip);
	const back = -h * (1 - c);
	return {
		...p,
		x: p.x + piece.out[0] * back,
		y: p.y - s * h,
		z: p.z + piece.out[1] * back,
		tip: (p.tip ?? 0) + tip
	};
}

/**
 * How a piece is drawn now: its placement (null: gone with the rubble) and its
 * char. `state` null, its building stands untouched.
 */
export function reliefPose(
	citySeed: number,
	piece: ReliefPiece,
	state: ReliefRuinState | null
): { placement: Placement | null; char: number } {
	if (!state || state.stage === 'standing') return { placement: piece.placement, char: 0 };
	if (state.stage === 'fallen' && state.sinkT === null) return { placement: null, char: 0 };
	const char = RELIEF_RUIN.char[state.stage];
	const hung = hungPlacement(piece, hangOf(citySeed, piece));
	let dx = 0,
		dy = 0,
		dz = 0;
	if (state.stage === 'rumbling' && state.rumbleT !== null) {
		const t = state.rumbleT;
		const a = state.seed * Math.PI * 2;
		const { amp, hz } = RELIEF_RUIN.rattle;
		dx = amp * Math.sin(2 * Math.PI * hz[0] * t + a);
		dz = amp * Math.sin(2 * Math.PI * hz[1] * t + a * 1.3 + 2);
	} else if (state.stage === 'fallen' && state.sinkT !== null) {
		const pose = sinkPose(state.sinkT, state.tall, state.seed);
		dx = pose.dx;
		dy = -pose.drop;
		dz = pose.dz;
	}
	if (!dx && !dy && !dz) return { placement: hung, char };
	return { placement: { ...hung, x: hung.x + dx, y: hung.y + dy, z: hung.z + dz }, char };
}

/** Its own stream for a building's debris (#1291): apart from every other draw. */
const debrisSeed = (citySeed: number, id: number): number =>
	((citySeed * 7919 + id * 104729 + 1291 * 3) >>> 0) % 2147483647;

/**
 * Up to RELIEF_RUIN.debris.most of a fallen building's own small pieces, lying
 * tipped on its heap (#1291): on the pile's slopes, inside its foot, never
 * longer than `longest`. The same for the same city. `pieces` are the
 * building's own (any order; sorted here so the pick never depends on it).
 */
export function rubbleDebris(
	layout: CityLayout,
	id: number,
	pieces: readonly ReliefPiece[],
	shape: RubbleShape,
	/** Triangles it may spend (render/city/index CityRuins debrisRoom): a piece that would pass it is left out. */
	room = DEBRIS_RESERVE
): Placement[] {
	const { kinds, most, longest } = RELIEF_RUIN.debris;
	const own = pieces
		.filter((p) => p.building === id && kinds.includes(p.kind))
		.sort(
			(a, b) =>
				a.part - b.part ||
				a.face - b.face ||
				a.up[0] - b.up[0] ||
				a.along[0] - b.along[0] ||
				a.kind.localeCompare(b.kind)
		);
	if (!own.length) return [];
	const rnd = seeded(debrisSeed(layout.seed, id));
	const out: Placement[] = [];
	const taken = new Set<number>();
	let left = Math.min(room, DEBRIS_RESERVE);
	for (let i = 0; i < most && taken.size < own.length; i++) {
		let k = Math.floor(rnd() * own.length);
		while (taken.has(k)) k = (k + 1) % own.length;
		taken.add(k);
		const piece = own[k]!;
		const p = piece.placement;
		// Its draws all made first, so leaving it out never shifts the next.
		const draws = [rnd(), rnd(), rnd(), rnd(), rnd(), rnd()] as const;
		const tris = itemTriangles(p.item);
		if (tris > left) continue;
		left -= tris;
		// Up the pile's slope, a share of the way to its crest, on one of its sides.
		const share = 0.2 + 0.5 * draws[0];
		const r = pileRectAt(shape, share);
		const side = Math.floor(draws[1] * 4);
		const u = 0.15 + 0.7 * draws[2];
		const x = side < 2 ? r.x0 + (r.x1 - r.x0) * u : side === 2 ? r.x0 + 0.4 : r.x1 - 0.4;
		const z = side >= 2 ? r.z0 + (r.z1 - r.z0) * u : side === 0 ? r.z0 + 0.4 : r.z1 - 0.4;
		const width = itemSize(p.item)[0] * (p.stretch ?? 1) * p.scale;
		const stretch = width > longest ? (p.stretch ?? 1) * (longest / width) : p.stretch;
		out.push({
			item: p.item,
			x,
			y: shape.ground + shape.height * share,
			z,
			yaw: draws[3] * Math.PI * 2,
			scale: p.scale,
			...(stretch !== undefined && stretch !== 1 ? { stretch } : {}),
			// Lying on its face or its back, never flat: a piece thrown down, not laid.
			tip: (draws[4] < 0.5 ? 1 : -1) * (1.1 + 0.6 * draws[5]),
			rise: 0.15,
			prop: -1
		});
	}
	return out;
}

/** What tore a shopfront: the ruins' causes. */
export type TearCause = 'round' | 'missile' | 'dumbfire' | 'slam';

/**
 * A run's torn shopfronts (#2425, `Run.ruins`), as plain data: each by its
 * place among the city's (`shopfrontsOf`). Replaced, never written in place.
 */
export interface TearState {
	readonly torn: readonly number[];
	/** Hits on their way to a shopfront, landing at `at` (the run's clock, s). */
	readonly pending: readonly {
		readonly at: number;
		readonly cause: TearCause;
		readonly where: Vec3;
	}[];
}

/** Every shopfront whole: a new run's. */
export const NO_TEARS: TearState = { torn: [], pending: [] };

/**
 * The run's torn shopfronts (#1291): a round or a blast at a shopfront tears
 * its cloth, for the run. Core state in `state` (#2425), stepped on the fixed
 * tick with the ruins; the view swaps a torn shopfront for `TORN`. `shops` are
 * the city's shopfronts (core/city/relief `shopfrontsOf`): a torn one is known
 * by its place among them. Asked for at the first hit, never before.
 */
export class ReliefDamage {
	/** The record this stands at: a run's (`Run.ruins`), or every shopfront whole. */
	state: TearState = NO_TEARS;
	private known: readonly ReliefPiece[] | null = null;
	private readonly grid = new Map<string, number[]>();

	constructor(private readonly shops: () => readonly ReliefPiece[]) {}

	private get all(): readonly ReliefPiece[] {
		if (this.known) return this.known;
		this.known = this.shops();
		this.known.forEach((p, i) => {
			const k = cellKey(Math.floor(p.placement.x / CELL), Math.floor(p.placement.z / CELL));
			const list = this.grid.get(k);
			if (list) list.push(i);
			else this.grid.set(k, [i]);
		});
		return this.known;
	}

	/** A hit at `where`, landing at `at` (the run's clock, s): kept only if it will reach a whole shopfront. */
	hit(cause: string, where: Vec3, at: number): void {
		if (!(cause in RELIEF_RUIN.tear)) return;
		const hit = { at, cause: cause as TearCause, where: { x: where.x, y: where.y, z: where.z } };
		if (this.reached(hit).length)
			this.state = { ...this.state, pending: [...this.state.pending, hit] };
	}

	/** Lands what is due by `now`: the shopfronts it tore this step, by their places. */
	step(now: number): readonly number[] {
		const { pending } = this.state;
		if (!pending.some((h) => h.at <= now)) return [];
		this.state = { ...this.state, pending: pending.filter((h) => h.at > now) };
		const fresh: number[] = [];
		for (const h of pending) {
			if (h.at > now) continue;
			const torn = this.reached(h);
			if (!torn.length) continue;
			this.state = { ...this.state, torn: [...this.state.torn, ...torn] };
			fresh.push(...torn);
		}
		return fresh;
	}

	/** The whole shopfronts in a hit's reach. */
	private reached({ cause, where }: { cause: TearCause; where: Vec3 }): number[] {
		const { all } = this;
		const reach = RELIEF_RUIN.tear[cause]!;
		return this.near(where, reach).filter(
			(i) => distanceTo(all[i]!, where) <= reach && !this.state.torn.includes(i)
		);
	}

	private near(at: Vec3, reach: number): number[] {
		const out: number[] = [];
		const r = reach + 8;
		for (let cx = Math.floor((at.x - r) / CELL); cx <= Math.floor((at.x + r) / CELL); cx++)
			for (let cz = Math.floor((at.z - r) / CELL); cz <= Math.floor((at.z + r) / CELL); cz++)
				for (const i of this.grid.get(cellKey(cx, cz)) ?? []) out.push(i);
		return out;
	}
}

const CELL = 32;
const cellKey = (cx: number, cz: number) => `${cx},${cz}`;

/** Metres from `at` to a piece's box on its wall (0 inside it). */
export function distanceTo(piece: ReliefPiece, at: Vec3): number {
	const len = Math.hypot(piece.out[0], piece.out[1]) || 1;
	const ox = piece.out[0] / len,
		oz = piece.out[1] / len;
	// Its middle on the wall's plane: its placement stands at the middle of its run, a little out.
	const rx = at.x - piece.placement.x,
		rz = at.z - piece.placement.z;
	const half = (piece.along[1] - piece.along[0]) / 2;
	const s = Math.abs(rx * -oz + rz * ox);
	const o = (at.x - piece.wall[0]) * ox + (at.z - piece.wall[1]) * oz;
	const da = Math.max(0, s - half);
	const dOut = Math.max(-o, 0, o - piece.depth);
	const dUp = Math.max(piece.up[0] - at.y, 0, at.y - piece.up[1]);
	return Math.hypot(da, dOut, dUp);
}

/**
 * The torn shopfront (`TORN`), built here as the head and sill are (core/city/relief
 * reliefGeometry): 1 m wide and 1 m tall, stretched to its shopfront's run and
 * run up to its height (`Placement.tall`), its back on z = 0, facing +z. A
 * fascia bar along its top, its back left open on the wall (10 triangles), and
 * ten rags of cloth hanging off the bar's front edge, out and down, each one
 * triangle (10). Positions in Babylon's frame; every corner takes the instance's tint.
 */
export function tornGeometry(): { positions: number[]; indices: number[] } {
	const positions: number[] = [];
	const indices: number[] = [];
	const x0 = -0.5,
		x1 = 0.5,
		y0 = 0.78,
		y1 = 1,
		d = 0.14;
	// Counter-clockwise seen from outside, as reliefGeometry's.
	const quad = (a: number[], b: number[], c: number[], e: number[]) => {
		const k = positions.length / 3;
		positions.push(...a, ...b, ...c, ...e);
		indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
	};
	quad([x0, y0, d], [x1, y0, d], [x1, y1, d], [x0, y1, d]); // front
	quad([x0, y1, d], [x1, y1, d], [x1, y1, 0], [x0, y1, 0]); // top
	quad([x0, y0, 0], [x1, y0, 0], [x1, y0, d], [x0, y0, d]); // bottom
	quad([x1, y0, d], [x1, y0, 0], [x1, y1, 0], [x1, y1, d]); // +x end
	quad([x0, y0, 0], [x0, y0, d], [x0, y1, d], [x0, y1, 0]); // -x end
	// The rags: uneven widths and drops, a fixed pattern (the same cloth on every torn shop).
	const RAGS = [
		[0.02, 0.11, 0.42],
		[0.13, 0.19, 0.3],
		[0.21, 0.33, 0.55],
		[0.36, 0.41, 0.22],
		[0.43, 0.55, 0.48],
		[0.57, 0.62, 0.34],
		[0.64, 0.75, 0.6],
		[0.77, 0.83, 0.26],
		[0.85, 0.93, 0.45],
		[0.94, 0.99, 0.3]
	] as const;
	for (const [a, b, drop] of RAGS) {
		const k = positions.length / 3;
		const l = x0 + a,
			r = x0 + b;
		// Hangs from the bar's front foot, its tip out and down: torn cloth blown off its frame.
		positions.push(l, y0, d, r, y0, d, (l + r) / 2, y0 - drop, d + 0.25 * drop);
		// The same turn as the bar's front face (its first triangle: foot left, head right, foot right).
		indices.push(k, k + 1, k + 2);
	}
	return { positions, indices };
}

/**
 * Where a torn shopfront's rags stand (`TORN`): on its wall, its back on the
 * wall's plane (a procedural piece stands on its back, a kit one centred), run
 * along the shopfront's width and up its height.
 */
export function tornPlacement(piece: ReliefPiece): Placement {
	const p = piece.placement;
	const half = piece.depth / 2;
	return {
		item: TORN,
		x: p.x - piece.out[0] * half,
		y: piece.up[0],
		z: p.z - piece.out[1] * half,
		yaw: p.yaw,
		scale: 1,
		stretch: piece.along[1] - piece.along[0],
		tall: piece.up[1] - piece.up[0],
		prop: -1
	};
}

/** A torn shopfront as a piece of its own: its rags' placement, posed as a procedural piece (it never hangs). */
export function tornPiece(piece: ReliefPiece): ReliefPiece {
	return { ...piece, kind: 'head', placement: tornPlacement(piece), depth: 0.29 };
}
