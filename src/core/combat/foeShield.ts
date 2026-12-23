/**
 * The foes' shields (#796, David: "intruders should have shields as well with
 * similar color changes. their shields also regen over time. When hit, the
 * shields should appear similar to that of the player. after shields are
 * gone, small explosions should appear on the mech when hit").
 *
 * A foe's shield is the player's own (core/collision/shield): the same state,
 * the same flare and fade, the same blue, yellow and red by charge. It takes
 * a hit before the hull does; what a hit has left over once it is empty goes
 * on to the hull, so a missile is never wasted on a nearly empty shield.
 * Every hit, shield or hull, restarts its wait, and once the foe has been
 * left alone `shield.regenDelayMs` it refills over `shield.regenMs`.
 *
 * **Fights are no longer for it** (#796: "tune so a fight isn't much
 * longer"). The shield is carved out of the foe's hits-to-kill, not added to
 * them: it holds `share` of the tier's (core/combat/damage TIERS) and the
 * hull the rest. A foe shot without a break dies to exactly the rounds and
 * missiles it did before; only one the player lets go of gets its shield back.
 *
 * Canon (Canon.md): no Zentraedi mecha has a shield, as the VF-1 has none;
 * the player's is already an invention David kept as feedback (2026-12-07).
 * Every foe the player fights wears one, by model (`FOE_SHIELDED`).
 *
 * Engine-free. Every number is a pacing guess (Taste.md), not yet seen by David.
 */
import {
	createShield,
	defaultShieldTuning,
	holdShield,
	shieldCapacity,
	shieldFraction,
	strikeShield,
	type ShieldState,
	type ShieldTuning
} from '../collision/shield';
import { length, scale, sub, type Vec3 } from '../math';
import type { FoeModelId } from '../foes/pods';
import { climbEnabled } from '../guide/skill';
import type { Role } from '../waves/waves';
import { hitTarget, isDown, type Health, type HitEvent } from './damage';

export interface FoeShieldTuning {
	/** The share of a foe's hits-to-kill its shield holds; the hull keeps the rest. */
	readonly share: number;
	/** The shield's look and refill, as the player's: its capacity is set per foe. */
	readonly shield: ShieldTuning;
	/** Which models wear one (#796: every foe; a row turns one off). */
	readonly models: Readonly<Record<FoeModelId, boolean>>;
	/** The endless climb's shield step (#1953, `EDGE_SHIELD`); absent or null (`?climb=off`): none. */
	readonly edge?: EdgeShield | null;
}

/** The endless climb's refilling shield (#1953): who wears it, and how it grows with the edge. */
export interface EdgeShield {
	/** The wave roles that wear it: never the pods, the Glaugs or the Torraks, the soft targets. */
	readonly roles: readonly Role[];
	/** It arrives at edge level `from` and reaches its full size at `full`... */
	readonly from: number;
	readonly full: number;
	/** ...this share of the foe's hits-to-kill, on top of its shield (not carved out of its hull). */
	readonly share: number;
}

/**
 * The endless climb's shield step (#1953, guide/skill `CLIMB`): after aim and
 * speed, before health, the green Raus and the boss of an endless wave past
 * the plateau carry a bigger shield than the rest, one that refills like
 * theirs (and the player's, #692) after a calm few seconds unhit. It grows
 * from edge 5 to its full size at edge 10, a quarter of the foe's hits on top
 * of its own third: a Rau's 6-hit shield becomes 10.5, the boss's 20 becomes
 * 35. It shows as every foe's does, the player's bubble flaring blue where it
 * is struck, missiles as rounds. Taste call (taste:pacing): guesses, not yet
 * seen by David.
 */
export const EDGE_SHIELD: EdgeShield = {
	roles: ['armour', 'boss'],
	from: 5,
	full: 10,
	share: 0.25
};

/** The edge shield's extra hits on a foe of `max` hits-to-kill, `role` and `edge` (#1953); 0 for none. */
export function edgeShieldHits(
	max: number,
	role: Role | undefined,
	edge: number | undefined,
	t: EdgeShield | null | undefined
): number {
	const e = Math.floor(edge ?? 0);
	if (!t || !role || !t.roles.includes(role) || e < t.from) return 0;
	return max * t.share * Math.min(1, (e - t.from + 1) / (t.full - t.from + 1));
}

/** Every foe the player fights wears a shield; flip a row to leave a model bare. */
export const FOE_SHIELDED: Readonly<Record<FoeModelId, boolean>> = {
	regult: true,
	glaug: true,
	queadluun: true,
	miriya: true,
	torrak: true,
	battlesuit: true
};

export const FOE_SHIELDS: FoeShieldTuning = {
	// A third: a grunt's 6 is a 2-hit shield on a 4-hit hull (16 rounds, then 32).
	share: 1 / 3,
	shield: {
		...defaultShieldTuning,
		// Any hit holds it (the player's calm rule needs the foe's view of the fight).
		calm: null,
		// Left alone 3 s, it is full again 4 s later: a breather, not a reset.
		regenDelayMs: 3000,
		regenMs: 4000
	},
	models: FOE_SHIELDED,
	edge: EDGE_SHIELD
};

/**
 * `?foeshields=off` leaves the foes bare, as before #796 (its kill switch, `sim`); anything else, shielded.
 * `?climb=off` (#1953, `sim`) leaves out the endless climb's bigger shield (`EDGE_SHIELD`).
 */
export function pickFoeShields(search: string): FoeShieldTuning | null {
	const raw = new URLSearchParams(search).get('foeshields')?.trim().toLowerCase();
	if (raw === 'off' || raw === '0' || raw === 'false') return null;
	return climbEnabled(search) ? FOE_SHIELDS : { ...FOE_SHIELDS, edge: null };
}

/** A foe as its shield sees it: its hull, and its shield once it has one. */
export interface Shielded {
	readonly health: Health;
	/** Absent or null: not yet armed (armFoe), or bare. */
	readonly shield?: ShieldState | null;
	/** Its whole hits-to-kill, kept as its shield is carved out of `health` (armFoe); absent: `health.max`. */
	readonly toKill?: number;
	/** Its wave role and edge (#1953): a Rau or boss past the plateau wears the bigger shield. */
	readonly role?: Role;
	readonly edge?: number;
}

/**
 * Gives `foe` its shield, carved out of its health: `share` of its hits-to-
 * kill moves from the hull to the shield, and the endless climb's (#1953,
 * `EDGE_SHIELD`) adds to it. What it took to kill bare is kept as `toKill`,
 * for the score (#2709). Already armed, it is returned as it is.
 */
export function armFoe<T extends Shielded>(foe: T, tuning: FoeShieldTuning): T {
	if (foe.shield) return foe;
	const { max, left } = foe.health;
	const capacity = max * tuning.share;
	// By subtraction, so a grunt's 6 is exactly 2 and 4: a hair over would cost a round.
	const hull = max - capacity;
	const extra = edgeShieldHits(max, foe.role, foe.edge, tuning.edge);
	return {
		...foe,
		health: { max: hull, left: left >= max ? hull : (left * hull) / max },
		shield: { ...createShield(), capacity: capacity + extra },
		toKill: max
	};
}

/** How much a shield still holds at `atMs`, in hits' worth. */
export function shieldLeft(shield: ShieldState, atMs: number, tuning: ShieldTuning): number {
	return shieldCapacity(shield, tuning) * shieldFraction(shield, atMs, tuning);
}

/** How a blow of `damage` reads on the shield, 0-1: a round flickers it, a missile flares it. */
export function blowStrength(damage: number): number {
	return Math.min(1, 0.5 + damage);
}

/** What a volley did to a shielded foe. */
export interface ShieldedShot<T> {
	readonly foe: T;
	/** The hull's events, in order (core/combat/damage), as an unshielded foe's. */
	readonly events: HitEvent[];
	/** Hits the shield took, whole or in part: each flared it. */
	readonly absorbed: number;
	/** Hits that reached the hull: each a small explosion on the body. */
	readonly hull: number;
}

/**
 * `hits` of `damage` each at `atMs`, from `from` (where the fire came from,
 * for the flare's side): the shield takes each first, and the hull what is
 * left of it. `foe` must be armed (armFoe).
 */
export function shootShielded<T extends Shielded & { readonly position: Vec3 }>(
	foe: T,
	hits: number,
	damage: number,
	from: Vec3,
	atMs: number,
	tuning: ShieldTuning
): ShieldedShot<T> {
	let { health } = foe;
	let shield = foe.shield ?? null;
	const events: HitEvent[] = [];
	let absorbed = 0;
	let hull = 0;
	if (!shield || !(damage > 0)) return { foe, events, absorbed, hull };
	const to = sub(from, foe.position);
	const d = length(to);
	// Toward the fire; from inside it, straight up.
	const direction = d > 1e-6 ? scale(to, 1 / d) : { x: 0, y: 1, z: 0 };
	for (let i = 0; i < hits; i++) {
		if (isDown(health)) break;
		const left = shieldLeft(shield, atMs, tuning);
		const taken = left > 1e-9 ? Math.min(damage, left) : 0;
		if (taken > 0) {
			shield = strikeShield(
				shield,
				{ strength: blowStrength(damage), direction, damage: taken },
				atMs,
				tuning
			).shield;
			absorbed++;
		} else {
			// Down, the hull takes it, and the refill waits all the same.
			shield = holdShield(shield, atMs, tuning);
		}
		const rest = damage - taken;
		if (rest > 1e-9) {
			const hit = hitTarget(health, rest);
			health = hit.health;
			if (hit.event) events.push(hit.event);
			hull++;
		}
	}
	return { foe: { ...foe, health, shield }, events, absorbed, hull };
}
