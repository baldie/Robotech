/**
 * What an Invid Scout can see of the few others nearest it (#3500). ./swarm asks it
 * for arm B and Earth's default Directed Scouts (#3507, #3734).
 *
 * By Decision 0021 it is a sense and no more. A Scout gets what its own eyes would
 * show it of the others round it: how far off, which way round, and which way each is
 * moving. It never gets what another one knows or wants: no quarry, alert, orders,
 * felt engine or search, and nothing of the player, who is not even an argument here.
 * What it feels itself of protoculture (./feel) stays apart from this, for whoever
 * weighs the two.
 *
 * All of them must be asked of one snapshot, the Scouts as the tick began (`run.scouts`,
 * not core/run `scouted`'s list, which changes as each one goes). Then news crosses at
 * most one pair of eyes a tick, and by being seen, whatever order they are asked in.
 *
 * Engine-free, no clock, nothing random, and it changes nothing it is given.
 */
import { clearLine } from '../guide/alert';
import type { RoamWorld } from '../guide/roam';
import { INVID_SCOUT } from '../guide/skill';
import { STEP_MS } from '../loop';
import type { Spot } from './openGround';
import { PEEK } from './peek';
import { SCOUT, scoutBody, scoutUp, type Scout } from './scout';

/** The experiment's own numbers: guesses, to be tuned by it. */
export const NEIGHBORS = {
	/** It takes in no more of them than this, the nearest it can see. */
	most: 4,
	/** ...and none further off than this, m, one exactly there included. */
	range: 30,
	/** One going slower than this, m/s on plan, is standing still to it. */
	still: 0.25
} as const;

export interface NeighborTuning {
	readonly most: number;
	readonly range: number;
	readonly still: number;
}

/**
 * Tools-only query counters (#3508). Passed only by offline benchmarks; never affects
 * return values, never serialized, and left undefined in normal runs.
 */
export interface NeighborProbe {
	views: number;
	checks: number;
	rays: number;
	seen: number;
}

/** Another Scout, as one sees it. No unit but a share of something: what each is a share of is said. */
export interface Neighbor {
	/** How far off, as a share of `range`: 0 on top of it, 1 at the end of it. */
	readonly separation: number;
	/** Which way round from where it faces, in half turns, -1 to 1: 0 dead ahead (or right on top of it), 0.5 square to its right. */
	readonly bearing: number;
	/** Which way the other is moving, as a direction of length 1 by the way this one faces; both 0 for one standing still. */
	readonly moving: { readonly ahead: number; readonly right: number };
}

export interface NeighborView {
	/** The nearest first, `most` of them at the most. */
	readonly neighbors: readonly Neighbor[];
	/** How crowded it is, 0 to 1: each of `neighbors` counts for 1 on top of it, down to 0 at `range`, over `most`. */
	readonly density: number;
}

/** What one that sees none of them has: no neighbors, no crowd. */
export const NO_NEIGHBORS: NeighborView = Object.freeze({
	neighbors: Object.freeze([]),
	density: 0
});

const STANDING = Object.freeze({ ahead: 0, right: 0 });

/** On plan, right on top of it (m): there is no way round to it. */
const ON_TOP = 1e-6;

/** Its eyes now, as ./scout has them: how far either side (degrees), and all round inside `near` (m). */
export function eyesNow({ mind }: Scout): { readonly cone: number; readonly near: number } {
	if (mind.tends) return { cone: SCOUT.tend.cone, near: 0 };
	if (mind.peek !== undefined) return { cone: PEEK.half, near: 0 };
	return INVID_SCOUT;
}

/** How far round `heading` (x, z) off is, in half turns, -1 to 1. */
function bearingOf(x: number, z: number, heading: number): number {
	if (Math.hypot(x, z) < ON_TOP) return 0;
	const a = Math.atan2(x, z) - heading;
	return Math.atan2(Math.sin(a), Math.cos(a)) / Math.PI;
}

/** Which way `s` went over its last step, by the way `heading` faces. */
function movingOf(s: Scout, heading: number, still: number): Neighbor['moving'] {
	const x = s.position.x - s.before.position.x;
	const z = s.position.z - s.before.position.z;
	const went = Math.hypot(x, z);
	if (went <= (still * STEP_MS) / 1000) return STANDING;
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	return { ahead: (x * sin + z * cos) / went, right: (x * cos - z * sin) / went };
}

/** One it sees: who, how far off (m) and which way round. Whose id it is, is for a diagnosis and no Scout's. */
interface Seen {
	readonly s: Scout;
	readonly d: number;
	readonly bearing: number;
}

/** Those `neighborView` tells `me` of, the nearest first. */
function seenBy(
	me: Scout,
	all: readonly Scout[],
	sight: RoamWorld,
	hides?: (a: Spot, b: Spot) => boolean,
	t: NeighborTuning = NEIGHBORS,
	probe?: NeighborProbe
): Seen[] {
	if (probe) probe.views++;
	if (!scoutUp(me)) return [];
	const { position: here, heading } = me;
	const { cone, near } = eyesNow(me);
	const about: Seen[] = [];
	for (const s of all) {
		if (s.id === me.id || s.kind || !scoutUp(s)) continue;
		if (probe) probe.checks++;
		const x = s.position.x - here.x;
		const z = s.position.z - here.z;
		const d = Math.hypot(x, s.position.y - here.y, z);
		if (d > t.range) continue;
		const bearing = bearingOf(x, z, heading);
		if (d > near && Math.abs(bearing) * 180 > cone) continue;
		about.push({ s, d, bearing });
	}
	about.sort((a, b) => a.d - b.d || a.s.id - b.s.id);

	const eye = { x: here.x, y: here.y + SCOUT.eye, z: here.z };
	const out: Seen[] = [];
	for (const o of about) {
		if (out.length >= t.most) break;
		if (hides?.(here, o.s.position)) continue;
		if (probe) probe.rays++;
		if (!clearLine(sight, eye, scoutBody(o.s).center)) continue;
		out.push(o);
		if (probe) probe.seen++;
	}
	return out;
}

/**
 * What `me` sees of the other Scouts in `all` (Soldiers are not counted), in the
 * place `sight` has the walls of. `hides` is what else hides two spots from each
 * other: the dust (./storm `stormHides`), where there is any.
 *
 * Whom it cannot see never takes the place of one it can: it looks at them nearest
 * first, the lower id first of two as far off, until it has `most`. So a line is
 * traced only to those in range and in front of it, and no more once it has enough.
 */
export function neighborView(
	me: Scout,
	all: readonly Scout[],
	sight: RoamWorld,
	hides?: (a: Spot, b: Spot) => boolean,
	t: NeighborTuning = NEIGHBORS,
	probe?: NeighborProbe
): NeighborView {
	const neighbors: Neighbor[] = [];
	let crowd = 0;
	for (const { s, d, bearing } of seenBy(me, all, sight, hides, t, probe)) {
		const separation = d / t.range;
		neighbors.push({ separation, bearing, moving: movingOf(s, me.heading, t.still) });
		crowd += 1 - separation;
	}
	return neighbors.length ? { neighbors, density: crowd / t.most } : NO_NEIGHBORS;
}

/** Those themselves, for ./colony/company, which reads of each only how it holds itself (#4297). */
export const neighborsSeen = (...asked: Parameters<typeof neighborView>): Scout[] =>
	seenBy(...asked).map(({ s }) => s);
/** Who those are, for a diagnosis (#3507): never for a Scout, which is not told whom it sees. */
export const neighborIds = (...asked: Parameters<typeof neighborView>): number[] =>
	seenBy(...asked).map(({ s }) => s.id);
