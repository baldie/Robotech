/**
 * What an Enforcer's beam (./enforcerBeam) burns into the ground it hits (#4290): a big
 * charred patch, its middle where the beam went in, left there for the run.
 *
 * - **How big.** Core has no blast to it: the beam hurts what is in it and nothing
 *   beside. So the patch is worked out from the beam itself. Coming down aslant, a beam
 *   that thick meets the ground in a long oval, `BEAM.radius / sin(angle)` from its
 *   middle to its end; the flash there stands `FLASH` out. The char reaches the two
 *   together, all the way round: about 4 m from 20 m off, 6 from 45, 8 from 70.
 * - **On the ground, whatever its shape.** The patch is cut out of the ground's own faces,
 *   the flat and every flank of a dune or a heap under it (./land), so it lies along
 *   them. The floor of a house or a garage is left out.
 *
 * View only: read from the step's `heavy.beam`, it hurts nothing and changes nothing.
 * Engine-free; render/city/beamScorchKit draws it. The round shape is a guess
 * (colour-lighting), not yet seen by David.
 */
import { boxFaces, type Cut } from '../collision/cuts';
import { reachOf } from '../collision/reach';
import { groundTop } from '../city/ground';
import type { CityLayout, Rect } from '../city/layout';
import { footprintOf } from '../city/ruin';
import { minusRects } from '../city/stairFrame';
import { RETIRE_SECONDS, SPREAD_SECONDS } from '../combat/wreckScorch';
import { add, cross, dot, length, rotateVector, scale, smoothstep, sub, type Vec3 } from '../math';
import { ENFORCER } from './enforcer';
import { BEAM, type BeamLine } from './enforcerBeam';
import { hangarPlan } from './alphaHangar';
import { garagePlan } from './garage';
import { landTop } from './land';

/** How wide the sparks where it ends flash (m), and how far that is from their middle. */
export const FLASH_SIZE = 4;
export const FLASH = FLASH_SIZE / 2;
/** A face whose normal points up less than this is a wall: no char. */
const UP = 0.4;
/** An end this near the ground's top (m) is on it: not a car's roof or the open air. */
const ON = 0.1;
/** The flattest it ever comes down on level ground: at a quarry as far off as it fires. */
const FLATTEST =
	(ENFORCER.muzzle.y - ENFORCER.at) /
	Math.hypot(ENFORCER.beam.far, ENFORCER.muzzle.y - ENFORCER.at);

type Land = Pick<CityLayout, 'land'>;

/** The way up from the open land at (x, z). */
function upAt(layout: Land, { x, z }: Vec3): Vec3 {
	const by = 0.25;
	const dx = (landTop(layout, x - by, z) - landTop(layout, x + by, z)) / (2 * by);
	const dz = (landTop(layout, x, z - by) - landTop(layout, x, z + by)) / (2 * by);
	return scale({ x: dx, y: 1, z: dz }, 1 / Math.hypot(dx, 1, dz));
}

export interface Burn {
	readonly at: Vec3;
	/** From its middle to its edge (m). */
	readonly radius: number;
}

/** What `line` burns into the ground; null where it ends on something else, or on nothing. */
export function burnOf(layout: CityLayout, line: BeamLine): Burn | null {
	const { from, to } = line;
	if (line.building !== undefined || line.pane !== undefined) return null;
	const y = groundTop(layout, to.x, to.z);
	if (Math.abs(to.y - y) > ON) return null;
	const way = sub(to, from);
	const steep = Math.abs(dot(way, upAt(layout, to))) / (length(way) || 1);
	return { at: { x: to.x, y, z: to.z }, radius: FLASH + BEAM.radius / Math.max(steep, FLATTEST) };
}

/** The part of a flat convex ring on one side of a plane: where dot(normal, p) - offset, times `side`, is over 0. */
function clip(ring: readonly Vec3[], { normal, offset }: Cut, side: 1 | -1): Vec3[] {
	const off = (p: Vec3) => side * (dot(normal, p) - offset);
	return ring.flatMap((p, i) => {
		const q = ring[(i + 1) % ring.length]!;
		const [a, b] = [off(p), off(q)];
		const keep = a >= 0 ? [p] : [];
		return a >= 0 === b >= 0 ? keep : [...keep, add(p, scale(sub(q, p), a / (a - b)))];
	});
}

/** Smaller than this (m²) is no piece at all. */
const SPECK = 1e-4;
const areaOf = (ring: readonly Vec3[]) =>
	ring.slice(2).reduce((sum, p, i) => {
		const a = ring[0]!;
		return sum + length(cross(sub(ring[i + 1]!, a), sub(p, a))) / 2;
	}, 0);

/** What of `ring` is not inside the convex solid of `planes`: nothing is burnt twice, once under a dune and once on it. */
function outside(ring: Vec3[], planes: readonly Cut[]): Vec3[][] {
	const out: Vec3[][] = [];
	let rest = ring;
	for (const plane of planes) {
		const piece = clip(rest, plane, 1);
		if (piece.length >= 3 && areaOf(piece) > SPECK) out.push(piece);
		rest = clip(rest, plane, -1);
		// All of it was outside: as it was, in one piece.
		if (rest.length < 3 || areaOf(rest) <= SPECK) return out.length === 1 ? [ring] : out;
	}
	return out;
}

/** Under the flat ground, nothing shows. */
const UNDER: Cut = { normal: { x: 0, y: -1, z: 0 }, offset: 0 };

const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** The ground's faces inside a square `half` either way of `at`: flat convex rings, each lying on what is drawn there. */
export function groundIn(layout: CityLayout, at: Vec3, half: number): Vec3[][] {
	const square = { x0: at.x - half, x1: at.x + half, z0: at.z - half, z1: at.z + half };
	const { x0, x1, z0, z1 } = square;
	const floors = [
		...layout.buildings.map(footprintOf),
		...(layout.garages ?? []).map(garagePlan),
		...(layout.hangar ? [hangarPlan(layout.hangar)] : [])
	].filter((r) => overlap(r, square));
	const level = landTop(layout, at.x, at.z) > 0 ? 0 : at.y;
	const corners = [
		[x0, z0],
		[x1, z0],
		[x1, z1],
		[x0, z1]
	] as const;
	const flat = minusRects(corners, floors).map((p) => p.map(([x, z]) => ({ x, y: level, z })));
	const solids = (layout.land ?? []).flatMap(({ box: b }) => {
		const r = reachOf(b);
		const c = b.center;
		if (!overlap({ x0: c.x - r.x, x1: c.x + r.x, z0: c.z - r.z, z1: c.z + r.z }, square)) return [];
		const faces = boxFaces(b).map((face) => {
			const normal = rotateVector(b.orientation, face.normal);
			const ring = face.ring.map((p) => add(c, rotateVector(b.orientation, p)));
			return { normal, offset: face.offset + dot(normal, c), ring };
		});
		return [faces];
	});
	const sides: readonly Cut[] = [
		{ normal: { x: 1, y: 0, z: 0 }, offset: x1 },
		{ normal: { x: -1, y: 0, z: 0 }, offset: -x0 },
		{ normal: { x: 0, y: 0, z: 1 }, offset: z1 },
		{ normal: { x: 0, y: 0, z: -1 }, offset: -z0 }
	];
	const bare = (rings: Vec3[][], but?: (typeof solids)[number]) =>
		solids.reduce((left, s) => (s === but ? left : left.flatMap((r) => outside(r, s))), rings);
	const tops = solids.flatMap((faces) =>
		faces
			.filter((f) => f.normal.y >= UP)
			.flatMap((f) => {
				const ring = [...sides, UNDER].reduce((r, side) => clip(r, side, -1), [...f.ring]);
				return ring.length >= 3 && areaOf(ring) > SPECK ? bare([ring], faces) : [];
			})
	);
	return [...bare(flat), ...tops];
}

/** The most patches kept: past it the oldest fades out. One more slot is there for it to fade in. */
export const BEAM_SCORCH_CAP = { desktop: 12, lowPower: 6 } as const;
/** A beam in again this near the middle of a patch, against its radius, burns that one again. */
const SAME = 0.35;

export interface BeamScorch extends Burn {
	/** When it was burnt in, and when the beam was last on it: seconds on the scorch clock. */
	readonly born: number;
	hot: number;
	/** When a newer one took its place; Infinity while kept. */
	retired: number;
}

/** The beam on `burn` at `now`: the new patch, or null where it only goes on burning one that is there. */
export function layBeamScorch(
	marks: BeamScorch[],
	keep: number,
	burn: Burn,
	now: number
): BeamScorch | null {
	const kept = marks.filter((m) => m.retired === Infinity);
	const same = kept.find(
		(m) => Math.hypot(m.at.x - burn.at.x, m.at.z - burn.at.z) < SAME * m.radius
	);
	if (same) {
		same.hot = now;
		return null;
	}
	if (kept.length >= keep) kept[0]!.retired = now;
	// Only the newest to go still has a slot to fade in.
	const going = marks.filter((m) => m.retired !== Infinity);
	for (const m of going.slice(0, -1)) marks.splice(marks.indexOf(m), 1);
	const mark = { ...burn, born: now, hot: now, retired: Infinity };
	marks.push(mark);
	return mark;
}

/** How much of `m` shows at `now`, 0 to 1; and how old it looks (s): spreading, then glowing for as long as the beam is on it. */
export function beamScorchLook(m: BeamScorch, now: number): { fade: number; age: number } {
	const fade =
		m.retired === Infinity ? 1 : 1 - smoothstep(m.retired, m.retired + RETIRE_SECONDS, now);
	// Burnt again, its age goes back to just spread, never to nothing.
	return { fade, age: Math.min(now - m.born, now - m.hot + SPREAD_SECONDS) };
}
