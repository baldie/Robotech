/**
 * The SDF-1 hold dressed as the inside of a ship (#670, after #278). David,
 * 2026-12-10: "perhaps some pipes in the ceiling to indicate that this is
 * inside a ship, maybe some geometry in the ceiling so that it's not entirely
 * flat, rows of lights, and similarly with the walls. The inner walls ... don't
 * need lights, but a bit of protruding geometry and maybe some pipes here and
 * there, or power-related infrastructure". Decoration only: nothing here breaks.
 *
 * Engine-free and seeded by the city's seed: the same city has the same hold,
 * a new city a new one. render/city/holdDress.ts draws the plan into the hold's
 * own mesh (no new draw call); core/city/biome.ts turns the pieces big enough
 * to matter into collision boxes, so the hold stays sealed (#295).
 *
 * Walls are dressed along `holdWalls()`, a list of runs, each with its own
 * along and inward axes: every wall piece is placed by its distance along a
 * run, its height and its depth off the face. #672 (rounded corners, hull
 * bulges) can bend the runs and the dressing follows.
 *
 * Standard; `?holddress=off` is the kill switch: the hold as it was.
 *
 * Taste calls (taste:silhouettes, taste:colour-lighting): every size, share and
 * colour here is a guess, not yet seen by David (Taste.md).
 */
import { seeded } from '../breach/random';
import { ceilingBreach } from '../arrival/ceiling';
import { WALL_BREACH, wallBreach } from '../arrival/wall';
import { CITY, PILASTER, pilasters, WINDOW_DEPTH, type CityLayout } from './layout';
import { END_DOOR, endDoors } from './endDoors';
import { groundAt, levelsOf } from './levels';
import { depthZ, hullDepth, hullWallRuns, type Hull } from './hull';

/** The hold dressing (#670): standard, `?holddress=off` the kill switch. */
export function pickHoldDress(search: string): boolean {
	const raw = new URLSearchParams(search).get('holddress')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Guesses, not yet seen by David (Taste.md: silhouettes, colour-lighting). */
export const HOLD_DRESS = {
	/** Nothing of the ceiling's hangs lower than this under the plate: the fighter's air stays open. */
	maxDrop: 32,
	/** Share of the ceiling's bays by light: dark, strip rows, round fixtures, big panels. */
	lights: [0.24, 0.32, 0.24, 0.2] as const,
	/** Share of bays with a slab stepped down from the plate. */
	slabs: 0.25,
	/** Ceiling pipe runs along the hold and across it. */
	runsAlong: [4, 6] as const,
	runsAcross: [3, 5] as const,
	/** Hanging housings and round forms, over the whole ceiling. */
	housings: [16, 22] as const,
	rounds: [9, 12] as const,
	/** Of the housings, how many hang deep (below the girders, solid to a craft). */
	deep: [5, 8] as const,
	/** A wall piece stands no further than this off its wall, at street level: the pilasters' depth. */
	streetDepth: PILASTER.depth
} as const;

/** Which light a ceiling bay or a slab's underside shows (render/city/shader.ts `holdCeiling`). */
export type BayLight = 'dark' | 'strips' | 'rounds' | 'panels';
export const BAY_LIGHTS: readonly BayLight[] = ['dark', 'strips', 'rounds', 'panels'];

/** A wall of the hold to dress: a straight run from `a` to `b`, looking along `inward`. */
export interface WallRun {
	readonly name: 'end' | 'south' | 'north';
	readonly a: { readonly x: number; readonly z: number };
	readonly b: { readonly x: number; readonly z: number };
	/** Unit, along the run from a to b. */
	readonly along: { readonly x: number; readonly z: number };
	/** Unit, off the wall's face into the hold. */
	readonly inward: { readonly x: number; readonly z: number };
	readonly length: number;
}

function run(name: WallRun['name'], ax: number, az: number, bx: number, bz: number): WallRun {
	const length = Math.hypot(bx - ax, bz - az);
	const along = { x: (bx - ax) / length, z: (bz - az) / length };
	// The hold lies to the run's left, seen from above (x right, z up): along turned a quarter.
	const inward = { x: -along.z, z: along.x };
	return { name, a: { x: ax, z: az }, b: { x: bx, z: bz }, along, inward, length };
}

/**
 * The walls the dressing stands on: the -x end wall (the way in) and the two
 * long walls, up to the window wall's frame. Not the window wall: its glass stays clear.
 *
 * With the hull (#672), each long wall is its flat stretches between the
 * rounded corners and the bulges, and each bulge's plateau, its own run, its
 * face that much further in; the end wall runs between its rounded corners.
 * The curves themselves stand bare.
 */
export function holdWalls(hull?: Hull | null): WallRun[] {
	const { x0, x1, z0, z1 } = CITY;
	const end = x1 - WINDOW_DEPTH;
	if (!hull)
		return [
			run('end', x0, z1, x0, z0),
			run('south', x0, z0, end, z0),
			run('north', end, z1, x0, z1)
		];
	const out = [run('end', x0, z1 - hull.corners.north, x0, z0 + hull.corners.south)];
	for (const [a, b, d] of hullWallRuns(hull, 'south'))
		out.push(run('south', a, depthZ('south', d), b, depthZ('south', d)));
	for (const [a, b, d] of hullWallRuns(hull, 'north').reverse())
		out.push(run('north', b, depthZ('north', d), a, depthZ('north', d)));
	return out;
}

/** World (x, z) of a point `s` along `w` and `d` off its face. */
export function onWall(w: WallRun, s: number, d: number): { x: number; z: number } {
	return {
		x: w.a.x + w.along.x * s + w.inward.x * d,
		z: w.a.z + w.along.z * s + w.inward.z * d
	};
}

/** What a wall box is, for its look and whether it is solid. */
export type WallKind =
	'buttress' | 'rib' | 'housing' | 'transformer' | 'junction' | 'hatch' | 'tray' | 'ledge';

/** A box against a wall: `s0..s1` along it, `y0..y1` up, `d0..d1` off its face. */
export interface WallBox {
	readonly wall: number;
	readonly kind: WallKind;
	readonly s0: number;
	readonly s1: number;
	readonly y0: number;
	readonly y1: number;
	readonly d0: number;
	readonly d1: number;
	/** Its top meets the ceiling: no top face to draw. */
	readonly toCeiling: boolean;
}

/** A pipe's paint, by service (render/city/holdDress.ts colours them). */
export type PipeTone = 0 | 1 | 2 | 3 | 4 | 5;

/** A pipe up or along a wall: upright at `s0` (= `s1`) from y0 to y1, or level at y0 (= y1) from s0 to s1. */
export interface WallPipe {
	readonly wall: number;
	readonly upright: boolean;
	readonly s0: number;
	readonly s1: number;
	readonly y0: number;
	readonly y1: number;
	/** Its axis off the wall's face. */
	readonly d: number;
	readonly r: number;
	readonly tone: PipeTone;
}

/** A small upright post on a wall piece: a transformer's insulator. */
export interface WallPost {
	readonly wall: number;
	readonly s: number;
	readonly d: number;
	readonly y0: number;
	readonly y1: number;
	readonly r: number;
}

/** A ceiling bay between the girders and ribs: the plate's own face there, and its light. */
export interface CeilingBay {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly light: BayLight;
	/** 0-1: varies the rows' spacing and offset. */
	readonly seed: number;
}

/** A box hanging from the plate down to `y0`. */
export interface CeilingBox {
	readonly kind: 'slab' | 'housing' | 'beam';
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly y0: number;
	/** A slab's underside shows a light of its own. */
	readonly light?: BayLight;
	readonly seed: number;
}

/** A round form hanging from the plate: a drum, a round light, a big vent, a dome. */
export interface CeilingRound {
	readonly kind: 'drum' | 'lamp' | 'vent' | 'dome';
	readonly x: number;
	readonly z: number;
	readonly r: number;
	readonly y0: number;
}

/** A pipe under the plate, along x or z, from `from` to `to` at `at` across, its axis at `y`. */
export interface CeilingPipe {
	readonly axis: 'x' | 'z';
	readonly from: number;
	readonly to: number;
	readonly at: number;
	readonly y: number;
	readonly r: number;
	readonly tone: PipeTone;
}

export interface HoldDress {
	readonly walls: readonly WallRun[];
	readonly wallBoxes: readonly WallBox[];
	readonly wallPipes: readonly WallPipe[];
	readonly posts: readonly WallPost[];
	readonly bays: readonly CeilingBay[];
	readonly boxes: readonly CeilingBox[];
	readonly rounds: readonly CeilingRound[];
	readonly pipes: readonly CeilingPipe[];
}

/** An axis-aligned box in world metres: what a piece takes up, for collision and the tests. */
export interface Extent {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

/** The ribs along the hold under the plate, z of each (render/city/build.ts draws them). */
export function ribLines(): number[] {
	const out: number[] = [];
	for (let z = CITY.z0 + 175; z < CITY.z1 - 20; z += 350) out.push(z);
	return out;
}

/** Half a girder's width, half a rib's (render/city/build.ts). */
const GIRDER_HALF = 5;
const RIB_HALF = 3;

type Rnd = () => number;
const between = (rnd: Rnd, a: number, b: number) => a + (b - a) * rnd();
const count = (rnd: Rnd, [a, b]: readonly [number, number]) => a + Math.floor(rnd() * (b - a + 1));
function weighted<T>(rnd: Rnd, items: readonly T[], weights: readonly number[]): T {
	const total = weights.reduce((a, b) => a + b, 0);
	let r = rnd() * total;
	for (let i = 0; i < items.length; i++) {
		r -= weights[i]!;
		if (r < 0) return items[i]!;
	}
	return items[items.length - 1]!;
}

/** A stretch of a wall kept clear, at heights y0..y1. */
export interface Keep {
	readonly s0: number;
	readonly s1: number;
	readonly y0: number;
	readonly y1: number;
	/** A pilaster: what runs level along the wall may pass through it (it is deeper). */
	readonly pilaster?: boolean;
	/** The highway's end through the wall: its own door's frame (#863) keeps it there, for core/city/holdJoin. */
	readonly highway?: boolean;
}

/**
 * What each wall keeps clear: the pilasters (dressed already), the corners,
 * the way in and the air in front of it (#594), the highway's and the tram's
 * ends where they run out through a wall (#243, #297).
 */
export function keepClear(layout: CityLayout, walls: readonly WallRun[]): Keep[][] {
	const keep: Keep[][] = walls.map((w) => [
		{ s0: -1, s1: 14, y0: 0, y1: Infinity },
		{ s0: w.length - 14, s1: w.length + 1, y0: 0, y1: Infinity }
	]);
	const sOf = (w: WallRun, x: number, z: number) =>
		(x - w.a.x) * w.along.x + (z - w.a.z) * w.along.z;
	const offWall = (w: WallRun, x: number, z: number) =>
		(x - w.a.x) * w.inward.x + (z - w.a.z) * w.inward.z;
	walls.forEach((w, i) => {
		if (w.name !== 'end')
			for (const x of pilasters()) {
				const s = sOf(w, x, w.a.z);
				keep[i]!.push({
					s0: s - PILASTER.half - 1,
					s1: s + PILASTER.half + 1,
					y0: 0,
					y1: Infinity,
					pilaster: true
				});
			}
	});
	// The way in, high on the end wall, and a wide berth round it: every wave flies out of it.
	const door = wallBreach(layout);
	const endWall = walls.findIndex((w) => w.name === 'end');
	if (endWall >= 0) {
		const s = sOf(walls[endWall]!, door.hole.x, door.hole.z);
		const half = WALL_BREACH.half.z + 34;
		keep[endWall]!.push({
			s0: s - half,
			s1: s + half,
			y0: door.hole.y - WALL_BREACH.half.y - 40,
			y1: Infinity
		});
	}
	// Whatever runs out through a wall: the highway's ends, the tram's beam.
	const through = (x: number, z: number, half: number, top: number, highway = false) => {
		walls.forEach((w, i) => {
			const s = sOf(w, x, z);
			if (Math.abs(offWall(w, x, z)) < 40 && s > -half && s < w.length + half)
				keep[i]!.push({
					s0: s - half,
					s1: s + half,
					y0: 0,
					y1: top,
					...(highway ? { highway } : {})
				});
		});
	};
	const hw = layout.highway;
	if (hw)
		for (const sp of hw.spans)
			for (const k of [-0.5, 0.5]) {
				const x = sp.x + Math.sin(sp.yaw) * sp.length * k;
				const z = sp.z + Math.cos(sp.yaw) * sp.length * k;
				through(x, z, hw.width / 2 + 14, hw.y + 40, true);
			}
	const tram = levelsOf(layout).tram;
	if (tram) {
		through(tram.x0, tram.z, 24, 80);
		through(tram.x1, tram.z, 24, 80);
	}
	return keep;
}

const clearOf = (keep: readonly Keep[], s0: number, s1: number, y0: number, y1: number) =>
	keep.every((k) => s1 <= k.s0 || s0 >= k.s1 || y1 <= k.y0 || y0 >= k.y1);

/**
 * The dressing for `layout`'s hold: the same seed, the same hold. `endDoors`
 * false (`?enddoors=off`, #863) leaves standing what would cross a street's door.
 */
export function holdDress(layout: CityLayout, { endDoors: sealed = true } = {}): HoldDress {
	const rnd = seeded((layout.seed * 2654435761 + 670) >>> 0);
	const walls = holdWalls(layout.hull);
	const keep = keepClear(layout, walls);
	const wallBoxes: WallBox[] = [];
	const wallPipes: WallPipe[] = [];
	const posts: WallPost[] = [];
	const { ceiling } = CITY;
	// The ground at the foot of a wall: the street, or a terrace or deck against it.
	const footOf = (w: WallRun, s: number) => {
		const p = onWall(w, s, 3);
		return groundAt(layout, p.x, p.z);
	};
	const room = (wi: number, s0: number, s1: number, y0: number, y1: number) =>
		s0 >= 0 && s1 <= walls[wi]!.length && clearOf(keep[wi]!, s0, s1, y0, y1);
	// Pieces of one wall must not stand in each other, along the wall at street level.
	const taken: { wall: number; s0: number; s1: number; y0: number; y1: number }[] = [];
	const free = (wi: number, s0: number, s1: number, y0: number, y1: number) =>
		room(wi, s0, s1, y0, y1) &&
		taken.every((t) => t.wall !== wi || s1 <= t.s0 || s0 >= t.s1 || y1 <= t.y0 || y0 >= t.y1);
	const place = (b: WallBox) => {
		wallBoxes.push(b);
		taken.push({ wall: b.wall, s0: b.s0 - 1, s1: b.s1 + 1, y0: b.y0, y1: b.y1 });
	};

	walls.forEach((w, wi) => {
		// Long level runs first, the length of the wall: cable trays, a ledge, a pipe pair.
		const trayY = between(rnd, 34, 70);
		const ledgeY = between(rnd, 120, 210);
		const pipeY = between(rnd, 80, 108);
		const tone = (1 + Math.floor(rnd() * 5)) as PipeTone;
		// One piece a free stretch: they run on through the pilasters, which stand deeper.
		const level = keep[wi]!.filter((k) => !k.pilaster);
		for (const [s0, s1] of freeSpans(level, w.length, 0, Infinity, 30)) {
			wallBoxes.push({
				wall: wi,
				kind: 'tray',
				s0,
				s1,
				y0: trayY,
				y1: trayY + 1.4,
				d0: 0,
				d1: 2.2,
				toCeiling: false
			});
			wallPipes.push({
				wall: wi,
				upright: false,
				s0,
				s1,
				y0: pipeY,
				y1: pipeY,
				d: 3.2,
				r: 2.4,
				tone
			});
		}
		for (const [s0, s1] of freeSpans(level, w.length, ledgeY - 1, ledgeY + 2, 60))
			wallBoxes.push({
				wall: wi,
				kind: 'ledge',
				s0,
				s1,
				y0: ledgeY,
				y1: ledgeY + 1.8,
				d0: 0,
				d1: 4.5,
				toCeiling: false
			});

		// Then bay by bay, every 160 m or so: what stands out of it.
		const bay = 160;
		for (let b0 = 0; b0 < w.length; b0 += bay) {
			const b1 = Math.min(w.length, b0 + bay);
			// Buttresses: one or two, full height or partway up.
			const nb = rnd() < 0.25 ? 0 : rnd() < 0.6 ? 1 : 2;
			for (let k = 0; k < nb; k++) {
				const width = between(rnd, 7, 16);
				const s0 = between(rnd, b0 + 8, b1 - 8 - width);
				const full = rnd() < 0.55;
				const top = full ? ceiling : between(rnd, 70, 260);
				const depth = between(rnd, 3.5, HOLD_DRESS.streetDepth);
				if (!free(wi, s0, s0 + width, 0, top)) continue;
				place({
					wall: wi,
					kind: 'buttress',
					s0,
					s1: s0 + width,
					y0: 0,
					y1: top,
					d0: 0,
					d1: depth,
					toCeiling: full
				});
				// A shallower step on its top, now and then.
				if (!full && rnd() < 0.3) {
					const h = between(rnd, 18, 40);
					wallBoxes.push({
						wall: wi,
						kind: 'rib',
						s0: s0 - 1.5,
						s1: s0 + width + 1.5,
						y0: top,
						y1: top + h,
						d0: 0,
						d1: depth * 0.55,
						toCeiling: false
					});
				}
			}
			// A rib high up, the plate's frame meeting the ceiling.
			if (rnd() < 0.5) {
				const width = between(rnd, 3, 5);
				const s0 = between(rnd, b0 + 10, b1 - 10 - width);
				const y0 = between(rnd, 180, 300);
				if (free(wi, s0, s0 + width, y0, ceiling))
					place({
						wall: wi,
						kind: 'rib',
						s0,
						s1: s0 + width,
						y0,
						y1: ceiling,
						d0: 0,
						d1: between(rnd, 2.5, 4.5),
						toCeiling: true
					});
			}
			// A bundle of pipes climbing the wall into the ceiling.
			if (rnd() < 0.55) {
				const n = 2 + Math.floor(rnd() * 3);
				const rs = Array.from({ length: n }, () => between(rnd, 0.9, 2.6));
				const span = rs.reduce((a, r) => a + r * 2 + 1.2, 0);
				const s0 = between(rnd, b0 + 8, b1 - 8 - span);
				const foot = footOf(w, s0);
				const y0 = rnd() < 0.3 ? between(rnd, 20, 60) : foot;
				if (free(wi, s0, s0 + span, y0, ceiling)) {
					let s = s0;
					const tone = Math.floor(rnd() * 6) as PipeTone;
					for (const r of rs) {
						s += r + 0.6;
						wallPipes.push({
							wall: wi,
							upright: true,
							s0: s,
							s1: s,
							y0,
							y1: ceiling,
							d: r + 0.6,
							r,
							tone: rnd() < 0.7 ? tone : 0
						});
						s += r + 0.6;
					}
					taken.push({ wall: wi, s0: s0 - 1, s1: s0 + span + 1, y0, y1: ceiling });
				}
			}
			// At the street: a housing, a transformer with its insulators, a hatch, junction boxes.
			const kinds: WallKind[] = ['housing', 'transformer', 'hatch', 'housing'];
			const nStreet = 1 + Math.floor(rnd() * 3);
			for (let k = 0; k < nStreet; k++) {
				const kind = kinds[Math.floor(rnd() * kinds.length)]!;
				const width =
					kind === 'hatch'
						? between(rnd, 6, 10)
						: kind === 'transformer'
							? between(rnd, 10, 16)
							: between(rnd, 8, 22);
				const s0 = between(rnd, b0 + 6, b1 - 6 - width);
				const foot = footOf(w, s0 + width / 2);
				const h =
					kind === 'hatch'
						? between(rnd, 8, 12)
						: kind === 'transformer'
							? between(rnd, 7, 10)
							: between(rnd, 6, 18);
				const depth =
					kind === 'hatch'
						? 0.7
						: between(rnd, 3, kind === 'transformer' ? 6 : HOLD_DRESS.streetDepth - 1);
				if (!free(wi, s0, s0 + width, foot, foot + h + (kind === 'transformer' ? 6 : 0))) continue;
				place({
					wall: wi,
					kind,
					s0,
					s1: s0 + width,
					y0: foot,
					y1: foot + h,
					d0: 0,
					d1: depth,
					toCeiling: false
				});
				if (kind === 'transformer') {
					const r = 0.7;
					for (let j = 0; j < 2; j++)
						posts.push({
							wall: wi,
							s: s0 + (width * (j + 1)) / 3,
							d: depth * 0.5,
							y0: foot + h,
							y1: foot + h + between(rnd, 3.5, 5.5),
							r
						});
				}
			}
			for (let k = 0; k < 2; k++) {
				const width = between(rnd, 1.6, 3.6);
				const s0 = between(rnd, b0 + 4, b1 - 4 - width);
				const y0 = footOf(w, s0) + between(rnd, 3, 14);
				const h = between(rnd, 1.6, 3.4);
				if (rnd() < 0.6 || !free(wi, s0, s0 + width, y0, y0 + h)) continue;
				place({
					wall: wi,
					kind: 'junction',
					s0,
					s1: s0 + width,
					y0,
					y1: y0 + h,
					d0: 0,
					d1: between(rnd, 0.8, 1.4),
					toCeiling: false
				});
			}
			// High housings on the wall, some way up: power gear out of reach.
			if (rnd() < 0.45) {
				const width = between(rnd, 10, 24);
				const s0 = between(rnd, b0 + 8, b1 - 8 - width);
				const y0 = between(rnd, 40, 300);
				const h = between(rnd, 8, 22);
				if (free(wi, s0, s0 + width, y0, y0 + h))
					place({
						wall: wi,
						kind: 'housing',
						s0,
						s1: s0 + width,
						y0,
						y1: y0 + h,
						d0: 0,
						d1: between(rnd, 3, 6),
						toCeiling: false
					});
			}
		}
	});

	// The ceiling, bay by bay between the girders and the ribs.
	const xs = [CITY.x0, ...pilasters(), CITY.x1];
	const zs = [CITY.z0, ...ribLines(), CITY.z1];
	const bays: CeilingBay[] = [];
	for (let i = 0; i + 1 < xs.length; i++)
		for (let j = 0; j + 1 < zs.length; j++)
			bays.push({
				x0: xs[i]!,
				x1: xs[i + 1]!,
				z0: zs[j]!,
				z1: zs[j + 1]!,
				light: weighted(rnd, BAY_LIGHTS, HOLD_DRESS.lights),
				seed: rnd()
			});
	// Inside a bay, clear of its girders, ribs, the window wall's frame and the long walls.
	const inner = (b: CeilingBay) => ({
		x0: b.x0 + (b.x0 === CITY.x0 ? 4 : GIRDER_HALF + 4),
		x1: b.x1 - (b.x1 === CITY.x1 ? 14 : GIRDER_HALF + 4),
		z0: b.z0 + (b.z0 === CITY.z0 ? 12 : RIB_HALF + 4),
		z1: b.z1 - (b.z1 === CITY.z1 ? 12 : RIB_HALF + 4)
	});
	// The ceiling's hole (#215, `?entry=ceiling`) lies under the plate: nothing hangs over it.
	const hole = ceilingBreach(layout);
	const overHole = (x0: number, x1: number, z0: number, z1: number) =>
		x1 > hole.hole.x - hole.half.x - 30 &&
		x0 < hole.hole.x + hole.half.x + 30 &&
		z1 > hole.hole.z - hole.half.z - 30 &&
		z0 < hole.hole.z + hole.half.z + 30;
	// The way in's flight (#594): out of the end wall and down the hold. Nothing deep over it.
	const door = wallBreach(layout);
	const inFlight = (x0: number, z0: number, z1: number) =>
		x0 < CITY.x0 + 700 && z1 > door.hole.z - 140 && z0 < door.hole.z + 140;
	const boxes: CeilingBox[] = [];
	const rounds: CeilingRound[] = [];
	const used: { x0: number; x1: number; z0: number; z1: number }[] = [];
	const clash = (x0: number, x1: number, z0: number, z1: number) =>
		overHole(x0, x1, z0, z1) || used.some((u) => x1 > u.x0 && x0 < u.x1 && z1 > u.z0 && z0 < u.z1);

	for (const b of bays) {
		if (rnd() >= HOLD_DRESS.slabs) continue;
		const r = inner(b);
		const mx = between(rnd, 6, 26),
			mz = between(rnd, 6, 26);
		const s = { x0: r.x0 + mx, x1: r.x1 - mx, z0: r.z0 + mz, z1: r.z1 - mz };
		if (s.x1 - s.x0 < 30 || s.z1 - s.z0 < 30 || clash(s.x0, s.x1, s.z0, s.z1)) continue;
		const light = weighted(rnd, BAY_LIGHTS, [0.2, 0.3, 0.2, 0.3]);
		boxes.push({ kind: 'slab', ...s, y0: ceiling - between(rnd, 4, 11), light, seed: rnd() });
		used.push(s);
	}
	// Deeper beams across a few bays, girder to girder: trusses hung under the plate.
	for (let k = 0; k < 6; k++) {
		const b = bays[Math.floor(rnd() * bays.length)]!;
		if (b.x0 === CITY.x0 || b.x1 === CITY.x1) continue;
		const r = inner(b);
		const z = between(rnd, r.z0 + 10, r.z1 - 10);
		const x0 = b.x0 + GIRDER_HALF,
			x1 = b.x1 - GIRDER_HALF;
		if (clash(x0, x1, z - 3, z + 3)) continue;
		boxes.push({
			kind: 'beam',
			x0,
			x1,
			z0: z - 2.5,
			z1: z + 2.5,
			y0: ceiling - between(rnd, 12, 16),
			seed: rnd()
		});
		used.push({ x0, x1, z0: z - 4, z1: z + 4 });
	}
	const spot = (size: number) => {
		const b = bays[Math.floor(rnd() * bays.length)]!;
		const r = inner(b);
		if (r.x1 - r.x0 < size + 4 || r.z1 - r.z0 < size + 4) return null;
		const x = between(rnd, r.x0 + size / 2, r.x1 - size / 2);
		const z = between(rnd, r.z0 + size / 2, r.z1 - size / 2);
		return { x, z };
	};
	let deep = count(rnd, HOLD_DRESS.deep);
	const housings = count(rnd, HOLD_DRESS.housings);
	for (
		let k = 0;
		k < housings * 3 && boxes.filter((b) => b.kind === 'housing').length < housings;
		k++
	) {
		const w = between(rnd, 10, 34),
			l = between(rnd, 10, 34);
		const at = spot(Math.max(w, l));
		if (!at) continue;
		const x0 = at.x - w / 2,
			x1 = at.x + w / 2,
			z0 = at.z - l / 2,
			z1 = at.z + l / 2;
		if (clash(x0, x1, z0, z1)) continue;
		const goDeep = deep > 0 && !inFlight(x0, z0, z1);
		const drop = goDeep ? between(rnd, 22, HOLD_DRESS.maxDrop) : between(rnd, 5, 16);
		if (goDeep) deep--;
		boxes.push({ kind: 'housing', x0, x1, z0, z1, y0: ceiling - drop, seed: rnd() });
		used.push({ x0: x0 - 4, x1: x1 + 4, z0: z0 - 4, z1: z1 + 4 });
	}
	const nRounds = count(rnd, HOLD_DRESS.rounds);
	const roundKinds: CeilingRound['kind'][] = ['drum', 'lamp', 'vent', 'dome'];
	for (let k = 0; k < nRounds * 3 && rounds.length < nRounds; k++) {
		const r = between(rnd, 6, 16);
		const at = spot(r * 2);
		if (!at || clash(at.x - r, at.x + r, at.z - r, at.z + r)) continue;
		const kind = roundKinds[Math.floor(rnd() * roundKinds.length)]!;
		const drop =
			kind === 'dome' ? r * 0.7 : kind === 'vent' ? between(rnd, 2, 4) : between(rnd, 5, 14);
		rounds.push({ kind, x: at.x, z: at.z, r, y0: ceiling - Math.min(drop, CITY.girderDepth - 1) });
		used.push({ x0: at.x - r - 3, x1: at.x + r + 3, z0: at.z - r - 3, z1: at.z + r + 3 });
	}

	// Pipe runs under the plate: along the hold, and across it, dropping down both long walls.
	const pipes: CeilingPipe[] = [];
	const ribs = ribLines();
	const girders = pilasters();
	const bundle = (n: number) => Array.from({ length: n }, () => between(rnd, 1.4, 3.6));
	const nAlong = count(rnd, HOLD_DRESS.runsAlong);
	const alongAt: number[] = [];
	for (let k = 0; k < nAlong * 4 && alongAt.length < nAlong; k++) {
		const z = between(rnd, CITY.z0 + 30, CITY.z1 - 30);
		if (ribs.some((r) => Math.abs(r - z) < 14) || alongAt.some((a) => Math.abs(a - z) < 60))
			continue;
		alongAt.push(z);
		const rs = bundle(2 + Math.floor(rnd() * 3));
		const tone = Math.floor(rnd() * 6) as PipeTone;
		// From the end wall, or from somewhere along, to the window wall's frame or short of it.
		let from = rnd() < 0.6 ? CITY.x0 : between(rnd, CITY.x0 + 200, 0);
		const to = rnd() < 0.6 ? CITY.x1 - 8 : between(rnd, 200, CITY.x1 - 200);
		// Not across the ceiling's hole.
		if (z > hole.hole.z - hole.half.z - 30 && z < hole.hole.z + hole.half.z + 30) {
			from = Math.max(from, hole.hole.x + hole.half.x + 30);
		}
		if (to - from < 300) continue;
		let at = z - rs.reduce((a, r) => a + r + 0.5, 0);
		for (const r of rs) {
			at += r + 0.5;
			pipes.push({
				axis: 'x',
				from,
				to,
				at,
				y: ceiling - 1.2 - r,
				r,
				tone: rnd() < 0.75 ? tone : 0
			});
			at += r + 0.5;
		}
	}
	const nAcross = count(rnd, HOLD_DRESS.runsAcross);
	const acrossAt: number[] = [];
	// The long wall's run a pipe at x drops down: the one along x there, on the wall's own plane.
	const runAt = (name: 'south' | 'north', x: number) => {
		const i = walls.findIndex(
			(w) =>
				w.name === name &&
				Math.abs(w.a.z - (name === 'south' ? CITY.z0 : CITY.z1)) < 1e-6 &&
				x > Math.min(w.a.x, w.b.x) &&
				x < Math.max(w.a.x, w.b.x)
		);
		return i < 0 ? walls.findIndex((w) => w.name === name) : i;
	};
	const sAlong = (wi: number, x: number) => (x - walls[wi]!.a.x) * walls[wi]!.along.x;
	for (let k = 0; k < nAcross * 4 && acrossAt.length < nAcross; k++) {
		const x = between(rnd, CITY.x0 + 60, CITY.x1 - 80);
		if (girders.some((g) => Math.abs(g - x) < 16) || acrossAt.some((a) => Math.abs(a - x) < 120))
			continue;
		if (x > hole.hole.x - hole.half.x - 40 && x < hole.hole.x + hole.half.x + 40) continue;
		const rs = bundle(2 + Math.floor(rnd() * 2));
		const span = rs.reduce((a, r) => a + r * 2 + 1, 0);
		const southWall = runAt('south', x);
		const northWall = runAt('north', x);
		// Both long walls must have room for the drop, or it stays on the ceiling.
		const sS = sAlong(southWall, x) - span / 2;
		const sN = sAlong(northWall, x) - span / 2;
		const flat =
			!layout.hull ||
			[x - span / 2, x + span / 2].every(
				(px) =>
					hullDepth(layout.hull!, 'south', px) === 0 && hullDepth(layout.hull!, 'north', px) === 0
			);
		const drops =
			flat &&
			room(southWall, sS, sS + span, 0, ceiling) &&
			room(northWall, sN, sN + span, 0, ceiling);
		// Across the hull's faces only (#672): it runs into a bulge, not through it.
		const zFrom = CITY.z0 + (layout.hull ? hullDepth(layout.hull, 'south', x) : 0);
		const zTo = CITY.z1 - (layout.hull ? hullDepth(layout.hull, 'north', x) : 0);
		acrossAt.push(x);
		const tone = Math.floor(rnd() * 6) as PipeTone;
		let at = x - span / 2;
		for (const r of rs) {
			at += r + 0.5;
			const t = rnd() < 0.75 ? tone : 0;
			const y = ceiling - 1.2 - r;
			const d = r + 0.6;
			pipes.push({
				axis: 'z',
				from: zFrom + (drops ? d : 0),
				to: zTo - (drops ? d : 0),
				at,
				y,
				r,
				tone: t
			});
			if (drops) {
				const foot = (wi: number, s: number) => footOf(walls[wi]!, s);
				const s1 = sAlong(southWall, at);
				const s2 = sAlong(northWall, at);
				wallPipes.push({
					wall: southWall,
					upright: true,
					s0: s1,
					s1,
					y0: foot(southWall, s1),
					y1: y,
					d,
					r,
					tone: t
				});
				wallPipes.push({
					wall: northWall,
					upright: true,
					s0: s2,
					s1: s2,
					y0: foot(northWall, s2),
					y1: y,
					d,
					r,
					tone: t
				});
			}
			at += r + 0.5;
		}
		if (drops) {
			taken.push({ wall: southWall, s0: sS - 1, s1: sS + span + 1, y0: 0, y1: ceiling });
			taken.push({ wall: northWall, s0: sN - 1, s1: sN + span + 1, y0: 0, y1: ceiling });
		}
	}
	// Wall pieces the across-runs' drops now stand in: the pipes win.
	const dropped = wallPipes.filter((p) => p.upright);
	const kept = wallBoxes.filter(
		(b) =>
			b.kind === 'tray' ||
			b.kind === 'ledge' ||
			!dropped.some(
				(p) =>
					p.wall === b.wall &&
					p.s0 + p.r > b.s0 - 1 &&
					p.s0 - p.r < b.s1 + 1 &&
					p.y1 > b.y0 &&
					p.y0 < b.y1
			)
	);
	// The closed doors where the streets run into the end wall (#863): nothing stands
	// across a road's door. Taken out after the draw, so every other piece, on
	// every wall and the ceiling, is the one the seed always gave; a pipe that
	// climbed from the road starts over the door instead.
	const doors = (sealed ? endDoors(layout, walls) : [])
		.filter((d) => d.road !== 'highway')
		.map((d) => ({
			wall: d.wall,
			s0: d.s - d.half - END_DOOR.jamb - 1,
			s1: d.s + d.half + END_DOOR.jamb + 1,
			top: d.y1 + END_DOOR.lintel + 1
		}));
	const across = (wall: number, s0: number, s1: number, y0: number) =>
		doors.find((d) => d.wall === wall && s1 > d.s0 && s0 < d.s1 && y0 < d.top);
	const pipesClear = wallPipes.flatMap((p) => {
		const d = across(p.wall, p.s0 - p.r, p.s1 + p.r, p.upright ? p.y0 : p.y0 - p.r);
		if (!d) return [p];
		return p.upright && p.y1 > d.top ? [{ ...p, y0: d.top }] : [];
	});
	const boxesClear = kept.filter((b) => !across(b.wall, b.s0, b.s1, b.y0));
	const postsClear = posts.filter((p) => !across(p.wall, p.s - p.r, p.s + p.r, p.y0));
	return {
		walls,
		wallBoxes: boxesClear,
		wallPipes: pipesClear,
		posts: postsClear,
		bays,
		boxes,
		rounds,
		pipes
	};
}

/** The stretches of `0..length` clear of `keep` at heights y0..y1, each at least `min` long. */
function freeSpans(
	keep: readonly Keep[],
	length: number,
	y0: number,
	y1: number,
	min: number
): [number, number][] {
	const blocks = keep
		.filter((k) => !(y1 <= k.y0 || y0 >= k.y1))
		.map((k) => [k.s0, k.s1] as const)
		.sort((a, b) => a[0] - b[0]);
	const out: [number, number][] = [];
	let s = 0;
	for (const [a, b] of blocks) {
		if (a - s >= min) out.push([s, a]);
		s = Math.max(s, b);
	}
	if (length - s >= min) out.push([s, length]);
	return out;
}

/** A wall box's extent in world metres. */
export function wallBoxExtent(w: WallRun, b: WallBox): Extent {
	const p = onWall(w, b.s0, b.d0),
		q = onWall(w, b.s1, b.d1);
	return {
		x0: Math.min(p.x, q.x),
		x1: Math.max(p.x, q.x),
		y0: b.y0,
		y1: b.y1,
		z0: Math.min(p.z, q.z),
		z1: Math.max(p.z, q.z)
	};
}

/** A wall pipe's extent in world metres, from the wall's face out past the pipe. */
export function wallPipeExtent(w: WallRun, p: WallPipe): Extent {
	const a = onWall(w, p.s0 - p.r, 0),
		b = onWall(w, p.s1 + p.r, p.d + p.r);
	return {
		x0: Math.min(a.x, b.x),
		x1: Math.max(a.x, b.x),
		y0: p.upright ? p.y0 : p.y0 - p.r,
		y1: p.upright ? p.y1 : p.y0 + p.r,
		z0: Math.min(a.z, b.z),
		z1: Math.max(a.z, b.z)
	};
}

/**
 * What of the dressing is solid to a craft and to the pilot (#295, #670):
 * every wall piece but the small fittings, the pipes up and along the walls,
 * and whatever hangs from the ceiling lower than the girders, which the
 * hold's ceiling slab already holds a craft under.
 */
export function holdDressSolids(dress: HoldDress): Extent[] {
	const out: Extent[] = [];
	for (const b of dress.wallBoxes)
		if (b.kind !== 'junction' && b.kind !== 'hatch')
			out.push(wallBoxExtent(dress.walls[b.wall]!, b));
	for (const p of dress.wallPipes) out.push(wallPipeExtent(dress.walls[p.wall]!, p));
	const roof = CITY.ceiling - CITY.girderDepth;
	for (const b of dress.boxes)
		if (b.y0 < roof) out.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: roof + 1, z0: b.z0, z1: b.z1 });
	for (const r of dress.rounds)
		if (r.y0 < roof)
			out.push({
				x0: r.x - r.r,
				x1: r.x + r.r,
				y0: r.y0,
				y1: roof + 1,
				z0: r.z - r.r,
				z1: r.z + r.r
			});
	return out;
}
