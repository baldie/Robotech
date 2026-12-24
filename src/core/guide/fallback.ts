/**
 * Falling back on low shields (#1150). David, 2026-12-12: the foes should
 * "flee when low shields".
 *
 * Every foe wears a shield that refills when it is left alone (#796,
 * core/combat/foeShield), and till now none of them knew: shield gone, it
 * fought on from where it stood. Now a foe fighting a Veritech whose shield
 * is beaten down may break off, get its shield back, and return:
 *
 * A policy may also request a shield reset or an emergency escape (#2162).
 * This is a one-time choice of intent, independent of legs or flight.
 * Recovery, a timeout and the same cooldown still apply.
 *
 * - **The Regult (a grunt) panics.** As often as not it fights on; when it
 *   breaks, it turns its back and runs, guns silent (guide/roam's `wary`),
 *   and is back as soon as its shield is half up, or its nerve is.
 * - **The Glaug (the officer) withdraws.** It backs away down its street,
 *   facing the machine and firing (guide/footwork's backpedal, faster), till
 *   something stands between them; waits there for its shield; comes back
 *   with it nearly full. Found and hit where it hides, it moves on.
 * - **The boss never does** (#910: relentless).
 *
 * It never runs for ever: a fall-back lasts `maxMs` at most, and once back it
 * stands its ground for `againMs` whatever its shield does, so a foe pressed
 * without a break still dies where it stands, to the rounds it did before.
 * Only against the machine: a pilot on foot it does not fear (#411).
 *
 * How it sits in the mind (#813): a `Retreat` on the foe's roam state,
 * stepped inside guide/roam stepRoam on the fixed step. It keeps its own
 * count of ms since its shield was last hit, so it needs no clock; it rolls
 * once per broken shield, on the foe's own seeded generator.
 *
 * **Badly hurt** (#2940) is apart from the shield: with its hull nearly gone,
 * the same two kinds, already fighting a machine, go `wary` (ai/behaviour)
 * and keep away from it from then on, since a hull does not mend. The boss,
 * the armour and the siege walker never run, mid-fight or on spotting it
 * afresh (David, #2944 B; #2988).
 *
 * Standard; `?fallback=off` is the kill switch (`sim`: it changes the rules).
 * Every number in FALLBACK is a guess (taste:pacing), not yet seen by David.
 */
import { shieldFraction, type ShieldState, type ShieldTuning } from '../collision/shield';
import type { Role } from '../waves/waves';

/** How one unit type falls back; null, it never does. */
export interface Fall {
	/** Its shield at or under this, 0-1, it may fall back. */
	readonly low: number;
	/** The chance, 0-1, that a shield beaten that low sends it back: rolled once each time. */
	readonly chance: number;
	/**
	 * `run`: it turns and runs, holding its fire. `withdraw`: it backs away
	 * facing the machine and firing till it is out of its line, then waits.
	 */
	readonly style: 'run' | 'withdraw';
	/** A withdrawal's ground speed, m/s (a run is at its `wary` pace). */
	readonly speed: number;
	/** Its shield back to this, 0-1, it returns to the fight. */
	readonly ready: number;
	/** ...or after this long, ms, whatever its shield. */
	readonly maxMs: number;
	/** Back in the fight, it does not fall back again for this long, ms. */
	readonly againMs: number;
}

export type Fallbacks = Readonly<Record<Role, Fall | null>>;

export const FALLBACK: Fallbacks = {
	// The grunt: four times in ten it breaks, runs six seconds at most, and is back half-shielded.
	tactical: {
		low: 0,
		chance: 0.4,
		style: 'run',
		speed: 0,
		ready: 0.5,
		maxMs: 6000,
		againMs: 15000
	},
	// The officer: always, in good order, and it waits for nearly all of its shield.
	officer: {
		low: 0,
		chance: 1,
		style: 'withdraw',
		speed: 24,
		ready: 0.9,
		maxMs: 12000,
		againMs: 20000
	},
	// The green Queadluun-Rau (#1834): a flyer, fights on as the boss does.
	armour: null,
	// The siege walker (#1836): never falls back.
	siege: null,
	boss: null
};

/** `?fallback=off` (#1150): the kill switch; shield gone, a foe fights on where it stands. On otherwise. */
export function fallbackEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('fallback')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** How a foe of `role` falls back: with no role (a run without waves), as the boss: never. */
export function fallOf(table: Fallbacks, role: Role | undefined): Fall | null {
	return table[role ?? 'boss'];
}

/**
 * Whether a foe of `role`, badly hurt, breaks off a fight it is already in
 * (#2940): the kinds that fall back at all (David, #1150), never the boss
 * (#910), the armour or the siege walker.
 */
export function breaksOff(table: Fallbacks | null | undefined, role: Role | undefined): boolean {
	return !!table && fallOf(table, role) !== null;
}

/**
 * Whether a foe of `role` never runs for a low hull, fighting or just come upon
 * you (David, #2944 B): the boss, the armour and the siege walker. A fact of
 * its kind, so `?fallback=off` does not change it.
 */
export function neverRuns(role: Role | undefined): boolean {
	return fallOf(FALLBACK, role) === null;
}

/** One foe's retreat, kept in its roam state. */
/** A controller may request space or a break. Locomotion stays with the mover. */
export type Disengage = 'reset' | 'escape';

export interface Retreat {
	/** Latched for the whole manoeuvre, including a temporary loss of sight. */
	readonly intent?: Disengage;
	/** `back`: it is getting away. `hide`: out of the machine's line, it waits. */
	readonly phase: 'none' | 'back' | 'hide';
	/** Ms in this fall-back, both phases. */
	readonly ms: number;
	/** Ms till it may fall back again. */
	readonly coolMs: number;
	/** This broken shield has had its roll. */
	readonly rolled: boolean;
	/** Its shield's last hit as last seen (`ShieldState.hitAt`; null for none), and ms since. */
	readonly hitAt: number | null;
	readonly sinceMs: number;
}

export function createRetreat(): Retreat {
	return { phase: 'none', ms: 0, coolMs: 0, rolled: false, hitAt: null, sinceMs: 0 };
}

/** What one step of a foe's retreat reads. */
export interface RetreatInput {
	readonly fall: Fall;
	/** Its shield (#796); absent or null, it has none yet, or wears none. */
	readonly shield: ShieldState | null | undefined;
	readonly tuning: ShieldTuning;
	/** It is fighting a machine it has charged (or was, before it fell back). */
	readonly fighting: boolean;
	readonly request?: Disengage | undefined;
	/** Whether the machine has a line to it; asked only while it is getting away. */
	readonly inLine: () => boolean;
	readonly dtMs: number;
	/** Its own seeded generator. */
	readonly r: () => number;
}

/** How full its shield is, 0-1, `sinceMs` after its last hit; 1 with none. */
export function shieldNow(
	shield: ShieldState | null | undefined,
	sinceMs: number,
	tuning: ShieldTuning
): number {
	if (!shield || shield.hitAt === null) return 1;
	return shieldFraction(shield, shield.hitAt + sinceMs, tuning);
}

/** One fixed step of a foe's retreat. */
export function stepRetreat(was: Retreat, i: RetreatInput): Retreat {
	const f = i.fall;
	const hitAt = i.shield?.hitAt ?? null;
	const hit = hitAt !== was.hitAt;
	const sinceMs = hit ? 0 : was.sinceMs + i.dtMs;
	const charge = shieldNow(i.shield, sinceMs, i.tuning);
	const low = charge <= f.low;
	const requested = i.request && charge < f.ready ? i.request : undefined;
	const base = { hitAt, sinceMs };
	if (was.phase === 'none') {
		const coolMs = Math.max(0, was.coolMs - i.dtMs);
		// Its shield up off the floor again: the next time it is beaten down is a new roll.
		if (!low && !requested) return { ...was, ...base, coolMs, rolled: false };
		if (!i.fighting || coolMs > 0 || was.rolled) return { ...was, ...base, coolMs };
		if (requested)
			return { ...base, phase: 'back', ms: 0, coolMs: 0, rolled: true, intent: requested };
		const goes = f.chance >= 1 || i.r() < f.chance;
		return { ...base, phase: goes ? 'back' : 'none', ms: 0, coolMs: 0, rolled: true };
	}
	const ms = was.ms + i.dtMs;
	// Shield back, time up, or the fight is no longer with a machine: it returns.
	if (charge >= f.ready || ms >= f.maxMs || !i.fighting)
		return { ...base, phase: 'none', ms: 0, coolMs: f.againMs, rolled: low };
	if (was.phase === 'back')
		return {
			...was,
			...base,
			ms,
			phase: styleOf(f, was) === 'withdraw' && !i.inLine() ? 'hide' : 'back'
		};
	// Found and hit where it hides: it moves on.
	return { ...was, ...base, ms, phase: hit ? 'back' : 'hide' };
}

function styleOf(f: Fall, r: Retreat | undefined) {
	return r?.intent === 'escape' ? 'run' : r?.intent === 'reset' ? 'withdraw' : f.style;
}

/** Whether it is running, back turned (the grunt's). */
export const running = (fall: Fall | null, r: Retreat | undefined): boolean =>
	!!fall && styleOf(fall, r) === 'run' && !!r && r.phase !== 'none';

/** Whether it is backing away, facing the machine (the officer's). */
export const withdrawing = (fall: Fall | null, r: Retreat | undefined): boolean =>
	!!fall && styleOf(fall, r) === 'withdraw' && r?.phase === 'back';

/** Whether it waits out of the machine's line (the officer's). */
export const hiding = (fall: Fall | null, r: Retreat | undefined): boolean =>
	!!fall && styleOf(fall, r) === 'withdraw' && r?.phase === 'hide';
