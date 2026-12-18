/**
 * Players bump softly (#1788). David, 2026-12-16: "Yes they should but no
 * damage to prevent griefing - just to make the world feel a bit more real.
 * To prevent door blocking it should be a soft collision so you can squeeze
 * by." His rule from #1771 stands too: no collisions between players on U.N.
 * Spacy grounds or in the instanced hangars.
 *
 * Soft means resistance, never a shove (Scout's call on #1788): moving into
 * another player slows you, down to `1 - BUMP.slow` of your speed at most,
 * and you keep going until you are past. Nobody's position is ever moved by
 * anyone else, so a player standing still stays exactly where they are, and
 * no one can be pushed off a roof or out of cover. The slow goes by how much
 * of your own motion is closing on the other (so walking alongside, or ahead
 * of a chaser, slows nothing) and ramps in with overlap depth (so contact is
 * never a step, and phase 4b's prediction does not snap on a brush). Several
 * overlaps take the strongest slow, never the product, so three players in a
 * doorway pin nobody.
 *
 * Fighters in flight pass through each other: the step names the pair as a
 * brush, for the view's harmless shield flash (#190), and slows neither.
 *
 * Pure and deterministic: the world's step calls `bumpStep` once a tick, on
 * the 60 Hz tick, with the bodies of one zone (spec section 4.6) read from
 * the players' records, and scales each player's move by its answer. Render
 * only reads the brushes. Nothing here touches health.
 */
import { bunkersOf } from '../../city/bunker';
import type { CityLayout, Rect } from '../../city/layout';
import { inSpacyHangar, type SpacyHangar } from '../../city/spacyHangar';
import { inPassage } from '../../city/spacyPassage';
import { PILOT } from '../../onfoot/pilot';

/**
 * The feel (#1788, Scout's starting guesses, taste:pacing, not yet seen by
 * David): `slow` the most of your speed an overlap takes (half);
 * `ramp` the overlap, as a share of the two radii, at which that slow is in
 * full; `lotFade` metres over which the bump fades out into U.N. Spacy grounds.
 */
export const BUMP = { slow: 0.5, ramp: 0.5, lotFade: 2 } as const;

/**
 * Each body's radius on plan (metres). The pilot's is its wall radius; the
 * machines' are guesses at their hulls on plan, Fighter on its wheels.
 */
export const BODY_RADIUS = { pilot: PILOT.radius, guardian: 3, battloid: 2.5, fighter: 3 } as const;

/** One player's body this tick, from their record: where, how it means to move, how big, and whether it flies. */
export interface BumpBody {
	readonly id: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** The move it means to make this tick on plan, metres a second. */
	readonly vx: number;
	readonly vz: number;
	readonly r: number;
	/** A Fighter in flight (one rolling on its wheels is on the ground). */
	readonly flying: boolean;
}

/** How much of the bump holds at a point: 0 on U.N. Spacy grounds, 1 in the city, between across the lot line. */
export type GroundsWeight = (x: number, y: number, z: number) => number;

export interface BumpStep {
	/** Each body's speed scale this tick, `1 - BUMP.slow` .. 1. */
	readonly scales: ReadonlyMap<number, number>;
	/** Pairs of Fighters in flight overlapping this tick, lower id first: the shield flash, no harm. */
	readonly brushes: readonly (readonly [number, number])[];
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Ground bodies on different floors do not meet: their heights must be this close, or the radii if larger. */
const FLOOR_APART = 2;

/** How far `a` slows for `b`: 0 none .. 1 the full `BUMP.slow`. */
function slowFor(a: BumpBody, b: BumpBody, weight: number): number {
	const sum = a.r + b.r;
	const dx = b.x - a.x,
		dz = b.z - a.z;
	const d = Math.hypot(dx, dz);
	if (d >= sum || Math.abs(b.y - a.y) >= Math.max(FLOOR_APART, sum)) return 0;
	const speed = Math.hypot(a.vx, a.vz);
	if (speed === 0) return 0;
	// From a to b; dead on top of each other, the way a is going.
	const nx = d > 0 ? dx / d : a.vx / speed,
		nz = d > 0 ? dz / d : a.vz / speed;
	const into = a.vx * nx + a.vz * nz;
	const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
	const share = Math.max(0, Math.min(into, closing)) / speed;
	const depth = clamp01((sum - d) / (BUMP.ramp * sum));
	return share * depth * weight;
}

/**
 * One tick of the bump for the bodies of one zone: each one's speed scale and
 * the brushes. `on` false is `?bump=off`: everyone passes through everyone.
 */
export function bumpStep(bodies: readonly BumpBody[], grounds: GroundsWeight, on = true): BumpStep {
	const slow = new Map<number, number>(bodies.map((b) => [b.id, 0]));
	const brushes: [number, number][] = [];
	if (on) {
		const weight = new Map(bodies.map((b) => [b.id, clamp01(grounds(b.x, b.y, b.z))]));
		for (let i = 0; i < bodies.length; i++)
			for (let j = i + 1; j < bodies.length; j++) {
				const a = bodies[i]!,
					b = bodies[j]!;
				if (a.flying || b.flying) {
					const apart = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
					if (a.flying && b.flying && apart < a.r + b.r)
						brushes.push(a.id < b.id ? [a.id, b.id] : [b.id, a.id]);
					continue;
				}
				const w = Math.min(weight.get(a.id)!, weight.get(b.id)!);
				if (w === 0) continue;
				slow.set(a.id, Math.max(slow.get(a.id)!, slowFor(a, b, w)));
				slow.set(b.id, Math.max(slow.get(b.id)!, slowFor(b, a, w)));
			}
	}
	brushes.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
	const scales = new Map([...slow].map(([id, s]) => [id, 1 - BUMP.slow * s]));
	return { scales, brushes };
}

/** Players bump (#1788). `?bump=off` is the kill switch. A `sim` switch: players pass through each other everywhere, as the spec had it. */
export function pickBump(search: string): boolean {
	return new URLSearchParams(search).get('bump')?.trim().toLowerCase() !== 'off';
}

/**
 * Whether a driven car harms a machine it runs into (#1510): not when another
 * player drives it into a player's machine (#1788: griefing). Your own
 * machine, and anything nobody owns, still take #1510's harm.
 */
export function carHarmsMachine(driver: number | null, owner: number | null): boolean {
	return driver === null || owner === null || driver === owner;
}

/** Plan distance from (x, z) to a rect, 0 inside. */
function rectDistance(r: Rect, x: number, z: number): number {
	const dx = Math.max(r.x0 - x, 0, x - r.x1);
	const dz = Math.max(r.z0 - z, 0, z - r.z1);
	return Math.hypot(dx, dz);
}

/**
 * U.N. Spacy grounds (#1771, #1788): every depot's whole lot (its apron, the
 * hangar's lift on it, the blockhouse, the stair and the store room under
 * it) and the hangar's hall below. The bump fades in over `BUMP.lotFade`
 * past the lot line.
 *
 * Interim: built on today's grounds tests (`bunkersOf`, `inSpacyHangar`)
 * until the place lookup (#1763) lands; then this becomes the hangar
 * place's rule in `placeAt`, and this function goes.
 */
export function spacyGroundsOf(layout: CityLayout): GroundsWeight {
	const lots = bunkersOf(layout).flatMap(({ bunker: b }) => [b.foot, b.house, b.room]);
	const hangars: readonly SpacyHangar[] = layout.spacyHangars ?? [];
	return (x, y, z) => {
		// The hall, and the passage down to it (#1773): each player's own instance.
		if (hangars.some((h) => inSpacyHangar(h, { x, y, z }) || inPassage(h.passage, { x, y, z })))
			return 0;
		let near = Infinity;
		for (const r of lots) near = Math.min(near, rectDistance(r, x, z));
		return clamp01(near / BUMP.lotFade);
	};
}
