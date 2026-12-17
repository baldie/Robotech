/**
 * The flank (#1150): the second foe down a street goes round by the next one.
 * David, 2026-12-12: "I want them to feel less 'dumb'... and other city-biome
 * related things." The evaluation's item 7: "with two or more foes on you, the
 * second takes the parallel street".
 *
 * Before this, two foes that had spotted a Veritech from the same street came
 * down it in a column: the one behind stood with the other's hull in its line
 * (their rounds stop on each other's bodies, #971), and the player had every
 * foe in one sight line. Now the one behind turns off at the next cross
 * street, runs down the parallel street past where it has the machine, and
 * comes back at it down a cross street, from the side or behind.
 *
 * **The kinds stay different** (David: "the different AIs definitely feel
 * different from each other"): a row per unit type, never one number.
 * - The Regult (a grunt) never flanks: it comes straight down the street,
 *   which is what makes a Glaug with two Regults a different fight from
 *   three Regults.
 * - The Glaug (the officer) flanks: it lets whatever is ahead of it hold the
 *   street and goes round.
 * - The boss never does: it is the one that comes straight at you (#910:
 *   relentless), and its escorts are the ones that go round it.
 *
 * Only against the machine: a pilot on foot it comes straight at (#411).
 *
 * How it sits in the mind (#813): a `Flank` on the foe's roam state, its
 * waypoints laid by `flankOrders` (core/run calls it once a step after every
 * foe has moved, beside guide/tactics `command`) and walked inside guide/roam
 * stepRoam on the fixed step, as a plan: the streets to each waypoint, at its
 * charge. The quarry is an argument. Nothing here rolls. Engine-free, no clock.
 *
 * Standard; `?flank=off` is the kill switch (`sim`: it changes the rules).
 * Every number in FLANK is a guess (taste:pacing), not yet seen by David.
 */
import { edgeKey, openNode } from '../city/ways';
import { isDown } from '../combat/damage';
import type { Vec3 } from '../math';
import type { Role } from '../waves/waves';
import type { Lead } from './lead';
import type { Quarry, RoamWorld } from './roam';

/** How one unit type flanks. */
export interface Flanker {
	/** Another foe this near ahead of it on its street, metres, has the street: it goes round. */
	readonly column: number;
	/** ...with the machine at least this far on down the street, and no further off to its side than `beside`, metres. */
	readonly least: number;
	readonly beside: number;
	/** The way round is no longer than this, metres of street. */
	readonly most: number;
	/** It gives the flank up once the machine is this far from where it was when the flank was laid, metres. */
	readonly stale: number;
	/** ...or after this long, ms. */
	readonly maxMs: number;
	/** Ms after a flank before it may start another. */
	readonly againMs: number;
}

/** Each unit type's flank, by wave role; null, it never does. */
export type Flanks = Readonly<Record<Role, Flanker | null>>;

export const FLANK = {
	// The grunt: straight down the street.
	tactical: null,
	// The officer: whatever is ahead of it holds the street; it goes round.
	officer: {
		column: 260,
		least: 110,
		beside: 60,
		most: 700,
		stale: 160,
		maxMs: 25000,
		againMs: 12000
	},
	// The green Queadluun-Rau (#1834): a flyer, straight at you as the boss is.
	armour: null,
	// The siege walker (#1836): plods straight at you.
	siege: null,
	// The boss: straight at you.
	boss: null
} as const satisfies Flanks;

/** A waypoint is reached inside this, metres: wider than guide/roam's `arrive`, so it turns at the intersection. */
export const FLANK_ARRIVE = 8;

/** `?flank=off` (#1150): the kill switch; foes come down one street in a column, as before. On otherwise. */
export function flankEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('flank')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The flank a foe of `role` has: with no role (a run without waves), none. */
export function flankOf(table: Flanks, role: Role | undefined): Flanker | null {
	return role ? table[role] : null;
}

/** One foe's flank, kept in its roam state. */
export interface Flank {
	/** The intersections still to pass, in order; empty, it is not flanking. */
	readonly goals: readonly Vec3[];
	/** Where it had the machine when the flank was laid. */
	readonly for: Vec3 | null;
	/** Ms on this flank. */
	readonly ms: number;
	/** Ms till it may flank again. */
	readonly restMs: number;
}

export function createFlank(): Flank {
	return { goals: [], for: null, ms: 0, restMs: 0 };
}

/** Whether it is on a flank now. */
export const flanking = (f: Flank | undefined | null): boolean => !!f && f.goals.length > 0;

/** What one step of a foe's flank reads. */
export interface FlankInput {
	readonly flanker: Flanker;
	/** Where it stands. */
	readonly eye: Vec3;
	/** Where it has the machine; null, it has nothing to go round to (or a pilot on foot). */
	readonly at: Vec3 | null;
	readonly dtMs: number;
}

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

/** One fixed step of a foe's flank: a waypoint passed, the flank done with, or its rest run down. */
export function stepFlank(was: Flank, i: FlankInput): Flank {
	if (!was.goals.length)
		return was.restMs > 0 ? { ...was, restMs: Math.max(0, was.restMs - i.dtMs) } : was;
	const f = i.flanker;
	const ms = was.ms + i.dtMs;
	const goals = flat(i.eye, was.goals[0]!) < FLANK_ARRIVE ? was.goals.slice(1) : was.goals;
	const over =
		!goals.length || !i.at || ms >= f.maxMs || (!!was.for && flat(i.at, was.for) > f.stale);
	return over ? { goals: [], for: null, ms: 0, restMs: f.againMs } : { ...was, goals, ms };
}

/** A foe that may be given a flank, or hold a street: loose in the city, on the grid, up. */
const loose = (f: Lead | null): f is Lead =>
	!!f && !isDown(f.health) && !!f.roam && !f.drop && f.roam.joined;

/** Where a foe has the machine: with eyes and ears (#449), only once spotted; without, always. */
function has(f: Lead, quarry: Quarry): Vec3 | null {
	const a = f.roam!.alert;
	if (!a) return quarry.position;
	return a.state === 'spotted' ? a.at : null;
}

/**
 * The way round for a foe on the street line `line` (an index into `lines`),
 * `along` it, going `dir` (+1 or -1), with the machine at `to` along it: by
 * the parallel line `side` (-1 or +1) over. It turns off at the cross street
 * `turn` (an index into `cross`) and comes back at the first cross street at
 * or past the machine. Null if a run of it is built over (#664), or it leads
 * nowhere new.
 */
function wayRound(
	w: RoamWorld,
	zRunning: boolean,
	line: number,
	side: number,
	turn: number,
	dir: number,
	to: number
): { entry: Vec3; exit: Vec3; metres: number } | null {
	// Streets that run along z stand at each x in `xs`; their cross streets at each z in `zs`.
	const lines = zRunning ? w.xs : w.zs;
	const cross = zRunning ? w.zs : w.xs;
	const over = line + side;
	if (over < 0 || over >= lines.length) return null;
	// The first cross street at or past the machine, the way it is going.
	let out = -1;
	for (let k = turn + dir; k >= 0 && k < cross.length; k += dir)
		if ((cross[k]! - to) * dir >= -20) {
			out = k;
			break;
		}
	if (out < 0) return null;
	const node = (l: number, c: number) => (zRunning ? { i: l, j: c } : { i: c, j: l });
	const open = (a: { i: number; j: number }, b: { i: number; j: number }) =>
		!w.closed?.has(edgeKey(a.i, a.j, b.i, b.j));
	// Off its street, down the next, and back: every run of it open.
	if (!open(node(line, turn), node(over, turn))) return null;
	for (let k = turn; k !== out; k += dir)
		if (!open(node(over, k), node(over, k + dir))) return null;
	if (!open(node(over, out), node(line, out))) return null;
	const a = node(over, turn);
	const b = node(over, out);
	if (!openNode(w.closed, w.xs, w.zs, a.i, a.j) || !openNode(w.closed, w.xs, w.zs, b.i, b.j))
		return null;
	const at = (n: { i: number; j: number }): Vec3 => ({ x: w.xs[n.i]!, y: 0, z: w.zs[n.j]! });
	return {
		entry: at(a),
		exit: at(b),
		metres: Math.abs(lines[over]! - lines[line]!) * 2 + Math.abs(cross[out]! - cross[turn]!)
	};
}

/**
 * The flanks between foes (#1150), once a step after they have all moved: a
 * foe whose unit type flanks, hunting a machine it has spotted down a street
 * another foe already holds ahead of it, is given the way round. `foes` is
 * the lead then the wave's escorts, as core/run keeps them; the same list
 * comes back, changed where a flank was laid.
 */
export function flankOrders(
	foes: readonly (Lead | null)[],
	w: RoamWorld,
	quarry: Quarry,
	table: Flanks = FLANK
): (Lead | null)[] {
	if (quarry.afoot) return foes as (Lead | null)[];
	let out: (Lead | null)[] | null = null;
	// Where the flanks under way come out: no two by the same street.
	const taken: Vec3[] = [];
	for (const f of foes) {
		const goals = f?.roam?.flank?.goals;
		if (goals?.length) taken.push(goals[goals.length - 1]!);
	}
	foes.forEach((foe, k) => {
		if (!loose(foe)) return;
		const f = flankOf(table, foe.role);
		const roam = foe.roam!;
		if (!f || flanking(roam.flank) || (roam.flank?.restMs ?? 0) > 0) return;
		// On a hunt of its own choosing: no post or order (#910), not falling back.
		if (roam.brain.action !== 'hunt') return;
		const tactic = roam.tactic;
		if (tactic?.post || tactic?.order) return;
		if (roam.retreat && roam.retreat.phase !== 'none') return;
		const at = has(foe, quarry);
		if (!at) return;
		// Its street: the line it is on, the way it is going, and the machine on down it.
		const zRunning = roam.from.i === roam.node.i;
		const line = zRunning ? roam.node.i : roam.node.j;
		const lineAt = zRunning ? w.xs[line]! : w.zs[line]!;
		const half = (zRunning ? w.xw[line]! : w.zw[line]!) / 2;
		const s = (p: { x: number; z: number }) => (zRunning ? p.z : p.x);
		const c = (p: { x: number; z: number }) => (zRunning ? p.x : p.z) - lineAt;
		const cross = zRunning ? w.zs : w.xs;
		const ahead = zRunning ? roam.node.j : roam.node.i;
		const behind = zRunning ? roam.from.j : roam.from.i;
		const dir = Math.sign(ahead - behind);
		if (!dir || Math.abs(c(foe.position)) > half) return;
		const here = s(foe.position);
		const to = (s(at) - here) * dir;
		if (to < f.least || Math.abs(c(at)) > f.beside) return;
		// Another foe has the street: ahead of it, short of the machine, and on it too.
		const held = foes.some((g, m) => {
			if (m === k || !loose(g) || !has(g, quarry)) return false;
			if (Math.abs(c(g.position)) > half) return false;
			const d = (s(g.position) - here) * dir;
			return d > 8 && d < Math.min(f.column, to);
		});
		if (!held) return;
		// It turns off at the nearer end of its run of street, if that is short of the machine.
		const turn =
			(cross[ahead]! - here) * dir < to - 30 &&
			Math.abs(cross[ahead]! - here) <= Math.abs(cross[behind]! - here)
				? ahead
				: behind;
		// The side the machine is on first (the lower side, with it on the centre line), then the other.
		const first = c(at) > 5 ? 1 : -1;
		for (const side of [first, -first]) {
			const way = wayRound(w, zRunning, line, side, turn, dir, s(at));
			if (!way) continue;
			const walk = way.metres + Math.abs(cross[turn]! - here);
			if (walk > f.most || taken.some((p) => flat(p, way.exit) < 10)) continue;
			taken.push(way.exit);
			out ??= [...foes];
			out[k] = {
				...foe,
				roam: {
					...roam,
					flank: { goals: [way.entry, way.exit], for: at, ms: 0, restMs: 0 }
				}
			};
			return;
		}
	});
	return out ?? (foes as (Lead | null)[]);
}
