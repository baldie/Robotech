/**
 * Spacing (#1150): two foes coming down one street at a Veritech walk it
 * abreast, not in a column. David, 2026-12-12: "I want them to feel less
 * 'dumb'". The evaluation's item 8: "Two pods hunting down one street walk in
 * a column and block each other's fire (their rounds stop on each other's
 * bodies since #971)."
 *
 * Before this, every foe walked its street's centre line, so two that had
 * spotted the machine from the same street came at it nose to tail: the one
 * behind fired into the back of the one ahead, and the player had both in
 * one sight line. Now the two take opposite sides of the street, the one
 * ahead keeping the side it was already on, and the one behind has a line
 * past it. Near the next intersection both close back on the centre line to
 * turn, as before.
 *
 * The flank (guide/flank) takes a Glaug out of a column by the next street;
 * this is the column that is left: two Regults, or a Glaug with no way round.
 *
 * **The kinds stay different** (David: "the different AIs definitely feel
 * different from each other"): a row per unit type, never one number.
 * - The Regult (a grunt) does it late and slowly: it plods a few seconds in
 *   the other's back before it drifts aside, and not all the way.
 * - The Glaug (the officer) steps wide at once.
 * - The boss never makes room: it comes down the middle (#910: relentless),
 *   and a foe in a column with it moves aside for it.
 *
 * Only against the machine: a pilot on foot it comes straight at (#411).
 *
 * How it sits in the mind (#813): a `File` on the foe's roam state, its side
 * set by `spacingOrders` (core/run calls it once a step after every foe has
 * moved, beside guide/flank `flankOrders`) and walked inside guide/roam
 * stepRoam on the fixed step, which counts how long it has been in the
 * column. The quarry is an argument. Nothing rolls. Engine-free, no clock.
 *
 * Standard (decided, #1150); `?spacing=off` is the kill switch (`sim`: it changes the rules). Every number in SPACING is
 * a guess (taste:pacing), not yet seen by David.
 */
import { isDown } from '../combat/damage';
import type { Vec3 } from '../math';
import type { Role } from '../waves/waves';
import { freeHalf } from './footwork';
import type { Lead } from './lead';
import type { Quarry, Roam, RoamWorld } from './roam';

/** How one unit type keeps out of another's line down a street. */
export interface Spacer {
	/** Another foe this near on its street, ahead or behind, metres along it, is a column. */
	readonly column: number;
	/** It moves aside only after this long in the column, ms. */
	readonly delayMs: number;
	/** ...this share of its street's free half-width (guide/footwork `freeHalf`), 0-1. */
	readonly share: number;
	/** ...at this speed across the street, m/s. */
	readonly sideSpeed: number;
}

/** Each unit type's spacing, by wave role; null, it never makes room. */
export type Spacings = Readonly<Record<Role, Spacer | null>>;

export const SPACING = {
	// The grunt: a few seconds in the other's back, then a slow drift most of the way over.
	tactical: { column: 160, delayMs: 2500, share: 0.8, sideSpeed: 5 },
	// The officer: wide at once.
	officer: { column: 260, delayMs: 300, share: 1, sideSpeed: 14 },
	// The green Queadluun-Rau (#1834): it flies over the street, down the middle.
	armour: null,
	// The siege walker (#1836): down the middle, the others round it.
	siege: null,
	// The boss: down the middle.
	boss: null
} as const satisfies Spacings;

/** `?spacing=off` (#1150): the kill switch; foes come down a street in a column, as before. On otherwise. A `sim` switch: it changes where foes walk. */
export function spacingEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('spacing')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The spacing a foe of `role` has: with no role (a run without waves), none. */
export function spacerOf(table: Spacings, role: Role | undefined): Spacer | null {
	return role ? table[role] : null;
}

/** One foe's place in a column, kept in its roam state. */
export interface File {
	/** The side of its street it takes: -1 or +1, across the street's centre line. */
	readonly side: number;
	/** Ms it has been in the column on that side. */
	readonly ms: number;
}

/**
 * Where across its street a foe in a column walks, metres off the centre
 * line: none till it has been in it `delayMs`, then its share of the free
 * half-width, on its side.
 */
export function fileLat(file: File | undefined, spacer: Spacer | null, width: number): number {
	if (!file || !spacer || file.ms < spacer.delayMs) return 0;
	return file.side * spacer.share * freeHalf(width);
}

/** One fixed step of a foe's place in a column: it counts the time. */
export function stepFile(was: File | undefined, dtMs: number): File | undefined {
	return was && { side: was.side, ms: was.ms + dtMs };
}

/** How near the next intersection, metres, a foe in a column eases back to the centre line to turn. */
export const TURN_IN = 50;

/** A foe that may be in a column: loose in the city, on the grid, up. */
const loose = (f: Lead | null): f is Lead =>
	!!f && !isDown(f.health) && !!f.roam && !f.drop && f.roam.joined;

/** Where a foe has the machine: with eyes and ears (#449), only once spotted; without, always. */
function has(f: Lead, quarry: Quarry): Vec3 | null {
	const a = f.roam!.alert;
	if (!a) return quarry.position;
	return a.state === 'spotted' ? a.at : null;
}

/** On a hunt of its own choosing at a machine it has: no post or order (#910), not falling back, not going round. */
function hunting(f: Lead, quarry: Quarry): boolean {
	const roam = f.roam!;
	if (roam.brain.action !== 'hunt' || !has(f, quarry)) return false;
	if (roam.tactic?.post || roam.tactic?.order) return false;
	if (roam.retreat && roam.retreat.phase !== 'none') return false;
	return !roam.flank?.goals.length;
}

/** The street a foe walks: the line it is on and where that stands, its half-width, and which way it goes. */
function streetOf(f: Lead, w: RoamWorld) {
	const { node, from } = f.roam!;
	const zRunning = from.i === node.i;
	const line = zRunning ? node.i : node.j;
	const at = zRunning ? w.xs[line]! : w.zs[line]!;
	const half = (zRunning ? w.xw[line]! : w.zw[line]!) / 2;
	const dir = zRunning ? Math.sign(node.j - from.j) : Math.sign(node.i - from.i);
	const s = (p: { x: number; z: number }) => (zRunning ? p.z : p.x);
	const c = (p: { x: number; z: number }) => (zRunning ? p.x : p.z) - at;
	return { zRunning, line, half, dir, s, c };
}

/**
 * The columns between foes (#1150, #2070), once a step after they have all
 * moved: a foe hunting a machine it has spotted, on the same street as another
 * doing the same, going the same way and near it along the street, takes a
 * side of it. The one ahead keeps the side it is on (its spacer's side, if it
 * has one, else the side the machine is on); each foe behind pairs with the
 * nearest foe ahead of it and takes the opposite side, so a column of three or
 * more alternates. A foe in no column has its side cleared. `foes` is the lead
 * then the wave's escorts, as core/run keeps them; the same list comes back,
 * changed where a side was given or cleared.
 */
export function spacingOrders(
	foes: readonly (Lead | null)[],
	w: RoamWorld,
	quarry: Quarry,
	table: Spacings = SPACING
): (Lead | null)[] {
	const sides = new Map<number, number>();
	if (!quarry.afoot) {
		const live = foes.map((f) => (loose(f) && hunting(f, quarry) ? f : null));
		// Ahead-most first, along each one's own way: the one in front picks first.
		const order = live
			.map((f, k) => ({ f, k }))
			.filter((e): e is { f: Lead; k: number } => !!e.f)
			.map((e) => ({ ...e, st: streetOf(e.f, w) }))
			.filter((e) => e.st.dir !== 0 && Math.abs(e.st.c(e.f.position)) <= e.st.half);
		order.sort((a, b) => b.st.s(b.f.position) * b.st.dir - a.st.s(a.f.position) * a.st.dir);
		for (let i = 0; i < order.length; i++) {
			const b = order[i]!;
			const st = b.st;
			// Pair each foe with the nearest foe ahead of it on the same street going the same way.
			for (let j = i - 1; j >= 0; j--) {
				const a = order[j]!;
				if (a.st.zRunning !== st.zRunning || a.st.line !== st.line || a.st.dir !== st.dir) continue;
				const d = (st.s(a.f.position) - st.s(b.f.position)) * st.dir;
				if (d <= 0) continue;
				const reach = Math.max(
					spacerOf(table, a.f.role)?.column ?? 0,
					spacerOf(table, b.f.role)?.column ?? 0
				);
				if (d <= reach) {
					const front = spacerOf(table, a.f.role);
					const kept = sides.get(a.k) ?? a.f.roam!.file?.side;
					const ca = st.c(a.f.position);
					const machineSide = st.c(has(a.f, quarry)!) >= 0 ? 1 : -1;
					const side = kept ?? (Math.abs(ca) > 1 ? Math.sign(ca) : machineSide);
					// The one in front: its side, unless it makes no room (the boss), and then the middle.
					if (front && !sides.has(a.k)) sides.set(a.k, side);
					if (spacerOf(table, b.f.role)) sides.set(b.k, front ? -side : ca >= 0 ? -1 : 1);
				}
				break;
			}
		}
	}
	let out: (Lead | null)[] | null = null;
	foes.forEach((foe, k) => {
		if (!foe?.roam) return;
		const was = foe.roam.file;
		const side = sides.get(k);
		if (side === undefined) {
			if (!was) return;
			const roam: { -readonly [K in keyof Roam]?: Roam[K] } = { ...foe.roam };
			delete roam.file;
			out ??= [...foes];
			out[k] = { ...foe, roam: roam as Roam };
			return;
		}
		if (was?.side === side) return;
		out ??= [...foes];
		out[k] = { ...foe, roam: { ...foe.roam, file: { side, ms: 0 } } };
	});
	return out ?? (foes as (Lead | null)[]);
}
