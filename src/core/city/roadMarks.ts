/**
 * The road's own surfaces (#1046, the city upgrade's slice 3,
 * docs/superpowers/specs/2026-12-12-city-upgrade-audit.md): where the paint
 * and the decals go, engine-free, so the tests can hold every one to the road
 * it lies on. render/city/roadPaint draws them on the lane paint. They add no
 * ground: the kerb drops #1046 built were cut (#1093, CutList.md), so the
 * pilot steps up the kerb at a crossing as anywhere else.
 *
 * The asphalt stays ours (#331) and no kit road tile is used (the audit's
 * B4: wrong scale, and their joints are squares on the asphalt). What the
 * EH98 Japanese Street kit lends is the street's furniture of paint: its
 * crossing (the bars, the stop line, the painted stop word, the green walk
 * and the gutter with its grates), and its manhole cover, each redrawn as
 * one flat quad of our own (8 triangles or fewer; the kit's lid is 432).
 *
 * Standard since David kept the Japanese street (#1176); the old road is gone.
 */
import { seeded } from '../breach/random';
import { localeOf } from '../world/locale';
import type { GroundSlab } from './ground';
import { hullGaps } from './hull';
import type { CityLayout, Street } from './layout';
import { SIDEWALK } from './layout';
import { groundAt } from './levels';
import { mouthFootprints } from './tunnel';
import { wayCrossings } from './ways';

/**
 * A street's character (the audit's slice 2 picks its props by it too):
 * `downtown` the boulevard and the avenue-wide streets, `shotengai` a 26 m
 * street most of whose buildings stand 28 m or lower (a shopping street),
 * `plain` the rest.
 */
export type StreetCharacter = 'downtown' | 'shotengai' | 'plain';

/** A shopping street: this wide at most, and most of its buildings this tall at most (the audit, slice 2). */
export const SHOTENGAI = { width: 26, height: 28 } as const;

const characters = new WeakMap<CityLayout, Map<Street, StreetCharacter>>();

/** What kind of street `s` is (see StreetCharacter). Pure: no random draw. */
export function streetCharacter(layout: CityLayout, s: Street): StreetCharacter {
	let known = characters.get(layout);
	if (!known) characters.set(layout, (known = new Map()));
	const got = known.get(s);
	if (got) return got;
	let out: StreetCharacter;
	if (localeOf(layout).smallTown) out = 'plain';
	else if (s.median > 0 || s.width >= 32) out = 'downtown';
	else if (s.width > SHOTENGAI.width) out = 'plain';
	else {
		const half = s.width / 2;
		let low = 0,
			all = 0;
		for (const b of layout.buildings) {
			const r = b.lot;
			const [lo, hi, a0, a1] = s.axis === 'x' ? [r.z0, r.z1, r.x0, r.x1] : [r.x0, r.x1, r.z0, r.z1];
			if (a1 <= s.from || a0 >= s.to) continue;
			// Fronting it: the lot's near edge within a sidewalk (and a little) of the kerb.
			const gap = Math.min(Math.abs(lo - (s.at + half)), Math.abs(s.at - half - hi));
			if (gap > SIDEWALK + 3) continue;
			all++;
			if (Math.max(...b.parts.map((p) => p.y1)) <= SHOTENGAI.height) low++;
		}
		out = all > 0 && low * 2 > all ? 'shotengai' : 'plain';
	}
	known.set(s, out);
	return out;
}

/** Where a street runs over the tunnel's mouths (#671): [from, to] along it, the apron included. */
export function mouthRuns(layout: CityLayout, s: Street): (readonly [number, number])[] {
	const t = layout.tunnel;
	if (!t || s.axis !== 'x' || Math.abs(s.at - t.z) > 1) return [];
	return mouthFootprints(t, 2).map((r) => [r.x0, r.x1] as const);
}

const teeCache = new WeakMap<Street, { layout: CityLayout; gaps: (readonly [number, number])[] }>();

/** hullGaps for a street, kept: it is the dear part of roadSurface, asked twice a street. */
function teesOf(layout: CityLayout, s: Street): (readonly [number, number])[] {
	if (!layout.hull) return [];
	const got = teeCache.get(s);
	if (got && got.layout.hull === layout.hull && got.layout.ways === layout.ways) return got.gaps;
	const gaps = hullGaps(layout.hull, s, layout.ways);
	teeCache.set(s, { layout, gaps });
	return gaps;
}

/**
 * Where a grid street's paint stops, in order along it: where a street
 * crosses, where the avenue's road does (#664), across a superblock's closed
 * piece of it (its ends stopped at the T), where the hull or its bent road
 * stands (#672), and over the tunnel's mouths (#671).
 */
export function streetGaps(layout: CityLayout, s: Street): (readonly [number, number])[] {
	return [
		...layout.streets
			.filter((c) => c.axis !== s.axis)
			.map((c) => [c.at - c.width / 2 - 2, c.at + c.width / 2 + 2] as const),
		...(layout.ways ?? [])
			.filter((w) => w.kind !== 'hull')
			.flatMap((w) => wayCrossings(w, s.axis, s.at, s.width / 2, 2)),
		...teesOf(layout, s),
		...(layout.superblocks ?? []).flatMap((m) =>
			m.closed
				.filter((c) => (s.axis === 'z' ? s.at > c.x0 && s.at < c.x1 : s.at > c.z0 && s.at < c.z1))
				.map((c) => (s.axis === 'z' ? [c.z0, c.z1] : [c.x0, c.x1]) as readonly [number, number])
		),
		...mouthRuns(layout, s)
	].sort((a, b) => a[0] - b[0]);
}

/** The painted runs of a street between its gaps (streetGaps). */
export function streetRuns(
	s: Street,
	gaps: readonly (readonly [number, number])[]
): [number, number][] {
	const runs: [number, number][] = [];
	let at = s.from;
	for (const [a, b] of gaps) {
		if (a > at) runs.push([at, a]);
		at = Math.max(at, b);
	}
	if (at < s.to) runs.push([at, s.to]);
	return runs;
}

export type RoadMarkKind = 'zebra' | 'stop' | 'word' | 'strip' | 'grate' | 'manhole';

/**
 * One mark, a rectangle in its street's frame: `a0..a1` along it, `o0..o1`
 * across it from its centre line (as build.ts lanes' strips).
 */
export interface RoadMark {
	readonly kind: RoadMarkKind;
	readonly street: Street;
	readonly a0: number;
	readonly a1: number;
	readonly o0: number;
	readonly o1: number;
	/**
	 * A word: the way its reader drives (+1 up the street, -1 down it). A strip:
	 * the kerb's side (+1 the + side). Otherwise 0.
	 */
	readonly dir: -1 | 0 | 1;
}

/** Sizes, metres. The kit's crossing (JS road_crosswalk) and the Mega Kit's bars (0.5 on, 0.5 off). */
export const ROAD = {
	/** The paint stands off each kerb by this much (the old zebras' clearance). */
	kerbClear: 1,
	/** A crossing on a grid street: from 0.5 m to this far back from where the run ends. */
	zebra: 4.5,
	/** The boulevard's crossings, where they always were (build.ts lanes before #1046). */
	boulevardZebra: 5.5,
	/** The stop line: this wide, this far behind the crossing (or the run's end where none). */
	stop: { width: 0.45, behind: 1, bare: 1 },
	/** The stop word: three characters, each this wide across and long along, this far apart, this far behind the stop line. */
	word: { width: 2.4, length: 3.2, gap: 0.6, behind: 1.5 },
	/** A narrow street's kerb strip: gutter, green walk and white line, this wide from the kerb. */
	strip: 2.2,
	/** A drain grate at the kerb: long along it, deep across, this far behind the stop line. */
	grate: { length: 0.8, depth: 0.4, behind: 1.5 },
	/** A manhole cover's square (the kit's lid is 0.63 m across). */
	manhole: 0.7
} as const;

/** The stop word's length along the street. */
export const WORD_LENGTH = 3 * ROAD.word.length + 2 * ROAD.word.gap;

/** A run end: where it is, which way the run meets it, what it meets. */
interface End {
	readonly at: number;
	/** +1 the run's far end (b), -1 its near end (a). */
	readonly dir: 1 | -1;
	/** The grid street it meets, if it meets one. */
	readonly cross: Street | null;
	/** Meets the hull's bent road at a T (#672). */
	readonly tee: boolean;
	/** Meets the avenue's road (#664). */
	readonly way: boolean;
}

export interface RoadSurface {
	readonly marks: readonly RoadMark[];
}

const surfaces = new WeakMap<CityLayout, RoadSurface>();

/**
 * Every mark of the road's surfaces. `paving`
 * is the raised ground (ground.ts): no mark lies on it.
 */
export function roadSurface(layout: CityLayout, paving: readonly GroundSlab[]): RoadSurface {
	const got = surfaces.get(layout);
	if (got) return got;
	const marks: RoadMark[] = [];
	// Left for years (#2893): no crossing, stop line or lid; what paint is left is the shader's (render/city/oldRoad).
	if (localeOf(layout).abandoned) {
		surfaces.set(layout, { marks });
		return { marks };
	}
	// Its own stream (#1046), so nothing else the city places moves.
	const rnd = seeded(layout.seed * 53 + 1046);
	const along = layout.streets.filter((s) => s.axis === 'x').sort((a, b) => a.at - b.at);
	const across = layout.streets.filter((s) => s.axis === 'z').sort((a, b) => a.at - b.at);
	const signals = layout.props.filter((p) => p.kind === 'signal');
	const onRoad = roadTest(layout, paving);
	for (const s of layout.streets) {
		const character = streetCharacter(layout, s);
		const half = s.width / 2;
		const gaps = streetGaps(layout, s);
		const tees = teesOf(layout, s);
		const wayGaps = (layout.ways ?? [])
			.filter((w) => w.kind !== 'hull')
			.flatMap((w) => wayCrossings(w, s.axis, s.at, half, 2));
		const others = s.axis === 'x' ? across : along;
		const endOf = (at: number, dir: 1 | -1): End => ({
			at,
			dir,
			cross:
				others.find(
					(c) =>
						Math.abs(c.at - dir * (c.width / 2 + 2) - at) < 0.01 && c.from < s.at && c.to > s.at
				) ?? null,
			tee: tees.some((g) => Math.abs((dir > 0 ? g[0] : g[1]) - at) < 0.01),
			way: wayGaps.some((g) => Math.abs((dir > 0 ? g[0] : g[1]) - at) < 0.01)
		});
		const add = (m: Omit<RoadMark, 'street'>) => {
			const mark = { ...m, street: s };
			if (onRoad(mark)) marks.push(mark);
		};
		for (const [a, b] of streetRuns(s, gaps)) {
			const marked = b - a > 40;
			// What each end gets, and how far in from it the paint is clear.
			const clear: number[] = [];
			for (const e of [endOf(b, 1), endOf(a, -1)]) {
				// The approach lane: on the left of the way in (left-hand traffic, as build.ts lanes).
				const side = e.dir;
				const boulevard = s.median > 0;
				// A crossing where a grid street meets it: the boulevard's at every gap, as before.
				const zebra =
					!!e.cross && (boulevard || marked) && !mouthRuns(layout, s).some((m) => m[0] === e.at);
				const deep = boulevard ? ROAD.boulevardZebra : ROAD.zebra;
				if (zebra) {
					const z0 = e.at - e.dir * 0.5,
						z1 = e.at - e.dir * deep;
					const k = half - ROAD.kerbClear;
					const pieces: [number, number][] = boulevard
						? [
								[-k, -s.median / 2],
								[s.median / 2, k]
							]
						: [[-k, k]];
					for (const [o0, o1] of pieces) add({ kind: 'zebra', a0: z0, a1: z1, o0, o1, dir: 0 });
				}
				// The boulevard keeps its own stop lines, arrows and dashes (build.ts lanes).
				if (boulevard) {
					clear.push(marked ? 14 : 6);
					continue;
				}
				const junction = !!e.cross || e.tee || e.way;
				if (!marked || !junction) {
					clear.push(character === 'shotengai' ? 2 : 4);
					continue;
				}
				// The stop line, behind the crossing or near the end, across the approach lane.
				const stopAt = zebra ? deep + ROAD.stop.behind : ROAD.stop.bare;
				const lane = character === 'shotengai' ? half - ROAD.strip : half - 0.6;
				const centre = character === 'shotengai' ? 0 : 0.4;
				const s0 = e.at - e.dir * stopAt,
					s1 = s0 - e.dir * ROAD.stop.width;
				add({ kind: 'stop', a0: s0, a1: s1, o0: side * centre, o1: side * lane, dir: 0 });
				let back = stopAt + ROAD.stop.width;
				// The stop word where no light stands: any signal at the junction ahead,
				// from the gap's edge across the crossing street (or 12 m with none).
				const reach = e.cross ? e.cross.width + 4 : 12;
				const signalled = signals.some((p) => {
					const a = (s.axis === 'x' ? p.x : p.z) - e.at,
						o = (s.axis === 'x' ? p.z : p.x) - s.at;
					return a * e.dir > -6 && a * e.dir < reach + 6 && Math.abs(o) < half + 4;
				});
				if (character === 'shotengai' && !signalled && !e.way) {
					const w0 = back + ROAD.word.behind;
					const mid = side * (lane / 2);
					add({
						kind: 'word',
						a0: e.at - e.dir * w0,
						a1: e.at - e.dir * (w0 + WORD_LENGTH),
						o0: mid - ROAD.word.width / 2,
						o1: mid + ROAD.word.width / 2,
						dir: e.dir
					});
					back = w0 + WORD_LENGTH;
				}
				// A drain grate at the kerb behind the stop line, where no kerb strip runs.
				if (character !== 'shotengai') {
					const g0 = e.at - e.dir * (stopAt + ROAD.stop.width + ROAD.grate.behind);
					add({
						kind: 'grate',
						a0: g0,
						a1: g0 - e.dir * ROAD.grate.length,
						o0: side * (half - 0.05),
						o1: side * (half - 0.05 - ROAD.grate.depth),
						dir: 0
					});
				}
				clear.push(back + 0.5);
			}
			const [clearB, clearA] = clear as [number, number];
			// A shopping street's kerb strips down both sides, clear of the crossings.
			if (character === 'shotengai' && b - clearB - (a + clearA) > 6)
				for (const side of [-1, 1] as const)
					add({
						kind: 'strip',
						a0: a + clearA,
						a1: b - clearB,
						o0: side * half,
						o1: side * (half - ROAD.strip),
						dir: side
					});
			// A manhole cover in each carriageway, somewhere down the middle of the run.
			const lo = a + Math.max(clearA, 16) + 2,
				hi = b - Math.max(clearB, 16) - 2;
			const lids: number[] =
				s.median > 0
					? [-1, 1].map((k) => k * (s.median / 2 + (half - s.median / 2) / 4))
					: character === 'shotengai'
						? [(rnd() < 0.5 ? -1 : 1) * 3.5]
						: [(rnd() < 0.5 ? -1 : 1) * (half / 2)];
			for (const o of lids) {
				const t = rnd();
				if (hi - lo < 2) continue;
				const c = lo + t * (hi - lo);
				const r = ROAD.manhole / 2;
				add({ kind: 'manhole', a0: c - r, a1: c + r, o0: o - r, o1: o + r, dir: 0 });
			}
		}
	}
	const out = { marks };
	surfaces.set(layout, out);
	return out;
}

/** A mark's rectangle in its street's frame. */
export type MarkRect = Pick<RoadMark, 'street' | 'a0' | 'a1' | 'o0' | 'o1'>;

/** A mark's corners on plan, in world metres: x, z. */
export function markCorners(m: MarkRect): [number, number][] {
	const s = m.street;
	const pt = (a: number, o: number): [number, number] =>
		s.axis === 'x' ? [a, s.at + o] : [s.at + o, a];
	return [pt(m.a0, m.o0), pt(m.a1, m.o0), pt(m.a1, m.o1), pt(m.a0, m.o1)];
}

/** Whether a point on plan is inside a slab's footprint (its polygon, or its turned box). */
function inSlab(g: GroundSlab, x: number, z: number, pad = 0): boolean {
	if (x < g.x0 - pad || x > g.x1 + pad || z < g.z0 - pad || z > g.z1 + pad) return false;
	if (g.turned) {
		const t = g.turned;
		const c = Math.cos(t.yaw),
			sn = Math.sin(t.yaw);
		const dx = x - t.x,
			dz = z - t.z;
		// Local x across, z along (ground.ts: yaw turns local onto the world as Geo.place does).
		const lx = c * dx - sn * dz,
			lz = sn * dx + c * dz;
		return Math.abs(lx) <= t.hx + pad && Math.abs(lz) <= t.hz + pad;
	}
	if (!g.poly) return true;
	const n = g.poly.length;
	let sign = 0;
	for (let i = 0; i < n; i++) {
		const a = g.poly[i]!,
			b = g.poly[(i + 1) % n]!;
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (l < 1e-9) continue;
		const d = ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / l;
		if (Math.abs(d) <= pad) continue;
		if (sign === 0) sign = Math.sign(d);
		else if (Math.sign(d) !== sign) return false;
	}
	return true;
}

/** The slabs whose footprint box reaches a point, from a 16 m bucket grid: the tests ask thousands of points. */
function slabsNear(paving: readonly GroundSlab[]): (x: number, z: number) => readonly GroundSlab[] {
	const cell = 16;
	const buckets = new Map<string, GroundSlab[]>();
	for (const g of paving)
		for (let i = Math.floor((g.x0 - 1) / cell); i <= Math.floor((g.x1 + 1) / cell); i++)
			for (let j = Math.floor((g.z0 - 1) / cell); j <= Math.floor((g.z1 + 1) / cell); j++) {
				const key = `${i},${j}`;
				const list = buckets.get(key);
				if (list) list.push(g);
				else buckets.set(key, [g]);
			}
	const none: GroundSlab[] = [];
	return (x, z) => buckets.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? none;
}

/**
 * Whether a mark lies on open road: every corner and its middle on the
 * street's carriageway (between its kerbs, off its median), at the street's
 * own level, and under no raised ground. Shared with the tests (roadMarks.checks).
 */
export function roadTest(
	layout: CityLayout,
	paving: readonly GroundSlab[]
): (m: MarkRect) => boolean {
	const near = slabsNear(paving);
	return (m) => {
		const s = m.street;
		const half = s.width / 2;
		for (const o of [m.o0, m.o1]) {
			if (Math.abs(o) > half + 1e-6) return false;
			if (s.median > 0 && Math.abs(o) < s.median / 2 - 1e-6) return false;
		}
		if (s.median > 0 && Math.sign(m.o0) !== Math.sign(m.o1) && m.o0 !== 0 && m.o1 !== 0)
			return false;
		const lo = Math.min(m.a0, m.a1),
			hi = Math.max(m.a0, m.a1);
		if (lo < s.from - 1e-6 || hi > s.to + 1e-6) return false;
		const pts = markCorners(m);
		const mid = (k: 0 | 1) => (pts[0]![k] + pts[2]![k]) / 2;
		for (const [x, z] of [...pts, [mid(0), mid(1)] as [number, number]]) {
			if (groundAt(layout, x, z) !== 0) return false;
			if (near(x, z).some((g) => inSlab(g, x, z, -0.01))) return false;
		}
		return true;
	};
}

/**
 * Whether a block's paving is a shopping street's (#1046, P.pavers): most of
 * its frontage, by length, on shotengai streets. Its kerbs are the streets'.
 * Asked of the whole block, so every piece it was cut into (round a pre-built
 * building's floor, a bunker's well, the hull, the avenue) is laid alike (#3781).
 */
export function shotengaiPaving(layout: CityLayout, g: GroundSlab): boolean {
	if (layout.gridPaving || g.kind !== 'paving') return false;
	const b = g.block ?? g;
	let on = 0,
		all = 0;
	for (const s of layout.streets) {
		const half = s.width / 2;
		const [lo, hi, a0, a1] = s.axis === 'x' ? [b.z0, b.z1, b.x0, b.x1] : [b.x0, b.x1, b.z0, b.z1];
		const facing =
			Math.abs(lo - (s.at + half)) < 0.5 || Math.abs(hi - (s.at - half)) < 0.5 ? true : false;
		if (!facing) continue;
		const length = Math.max(0, Math.min(a1, s.to) - Math.max(a0, s.from));
		all += length;
		if (streetCharacter(layout, s) === 'shotengai') on += length;
	}
	return all > 0 && on * 2 > all;
}
