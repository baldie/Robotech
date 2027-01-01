// What an Invid's eye and head do about an order, or about what it has noticed (#4060): how
// far each has come round to it, eased, for the Soldier, the Shock Trooper, the Enforcer and
// the Royal Command Battloids to hold in their own way (./soldierMoves and the rest). The eye
// goes first and the head after it. A Scout has its own (#4061).
//
// It goes by core's record alone (core/earth/colony signals, expression) and nothing reads it
// back. With no `mind` (the colony's tick) there is nothing of it, and every body is held just
// as it was before. Every number is a guess (taste: pacing, silhouettes), not yet seen by David.
import { expressionOf, MOOD_TICKS } from '../../core/earth/colony/expression';
import { followSignal, type Following } from '../../core/earth/colony/signals';
import { ORDERS } from '../../core/earth/invidOrders';
import { scoutUp, type Scout } from '../../core/earth/scout';
import { clamp } from './jointedMoves';

/** How a body looks at a thing, now: angles in radians to its left. */
export interface Regard {
	/** How much it is about anything at all, 0 to 1. */
	readonly on: number;
	/** Where its eye is, all told, and its head, off straight ahead. */
	readonly eye: number;
	readonly head: number;
	/** Called, and stood up to listen; its orders cut off; just startled: 0 to 1 each. */
	readonly heed: number;
	readonly lost: number;
	readonly start: number;
	/** For one that gives an order: where the place is, off straight ahead; null: it gives none. */
	readonly arm: number | null;
}

export const REGARD = {
	/** Sent off, it looks to the place this long before it only goes there (ms). */
	sentMs: 900,
	/** The furthest an eye comes round (radians), and a head. */
	eye: 0.95,
	head: 0.5,
	/** An eye is there this soon, a head after it, and the rest of it (ms). */
	eyeMs: 90,
	headMs: 260,
	bodyMs: 170,
	/** Left with nobody to lead it, it looks this far either way (radians), the eye this far ahead of its body's own turn. */
	scan: 0.7,
	leads: 0.9,
	/** Between two things, this long at each (ms). */
	tornMs: 420
} as const;

/** What a body is still coming out of: eased here, never read by the rules. */
export interface Minding {
	following: Following | null;
	on: number;
	eye: number;
	head: number;
	heed: number;
	lost: number;
	start: number;
	arm: number | null;
}
export const mindsNothing = (): Minding => ({
	...{ following: null, on: 0, eye: 0, head: 0, heed: 0, lost: 0, start: 0, arm: null }
});

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const within = (a: number, most: number) => Math.max(-most, Math.min(most, a));
const TICK_MS = 1000 / 60;

interface Wants {
	/** Off straight ahead; null: at nothing. */
	readonly to: number | null;
	readonly heed?: number;
	readonly lost?: number;
	readonly start?: number;
	readonly arm?: number;
}
const NOTHING: Wants = { to: null };

/** How far to its left the way `a` is. Core's headings grow to an Invid's right; its joints (./jointedModel) turn to its left. */
const leftOf = (a: number, s: Scout) => wrap(s.heading - a);

/** What `s` would have its eye do. */
function wants(s: Scout, now: Following | null, mind: number): Wants {
	const { x, z } = s.position;
	const off = (at: { readonly x: number; readonly z: number }) =>
		Math.hypot(at.x - x, at.z - z) < 0.5 ? 0 : leftOf(Math.atan2(at.x - x, at.z - z), s);
	const scan = (k: number) => -REGARD.scan * Math.sin(k * 2 * Math.PI + REGARD.leads);
	if (now) {
		const { does, at, ms, since } = now;
		if (does === 'lost') return { to: scan(ms / ORDERS.lostMs), lost: 1 };
		if (!at) return NOTHING;
		const to = off(at);
		if (does === 'called') return { to, heed: 1 };
		if (does === 'sent') return since < REGARD.sentMs ? { to } : NOTHING;
		return { to, arm: to };
	}
	const mood = expressionOf(s, mind);
	if (!mood || mood.mood === 'quiet') return NOTHING;
	if (mood.mood === 'lost') return { to: scan(mood.since / MOOD_TICKS.lost), lost: 0.6 };
	const { bearing = s.heading, other, since } = mood;
	const second = other !== undefined && Math.floor((since * TICK_MS) / REGARD.tornMs) % 2 === 1;
	return {
		to: leftOf(second ? other : bearing, s),
		start: mood.mood === 'startled' ? 1 - since / MOOD_TICKS.startled : 0
	};
}

/** `m` `ms` on, after `s`, the colony at tick `mind`; absent: about nothing. `slow`: how many times slower than a Soldier it is. */
export function followRegard(
	m: Minding,
	s: Scout,
	ms: number,
	mind: number | undefined,
	slow = 1
): void {
	const live = mind !== undefined && scoutUp(s);
	m.following = live ? followSignal(m.following, s, ms) : null;
	const now = live ? wants(s, m.following, mind) : NOTHING;
	const ease = (v: number, to: number, over: number) => {
		const next = v + (to - v) * (1 - Math.exp(-ms / (over * slow)));
		return Math.abs(next - to) < 1e-3 ? to : next;
	};
	const { eyeMs, headMs, bodyMs } = REGARD;
	m.on = ease(m.on, now.to === null ? 0 : 1, bodyMs);
	m.eye = ease(m.eye, within(now.to ?? 0, REGARD.eye), eyeMs);
	m.head = ease(m.head, within(now.to ?? 0, REGARD.head), headMs);
	m.heed = ease(m.heed, now.heed ?? 0, bodyMs);
	m.lost = ease(m.lost, now.lost ?? 0, bodyMs);
	m.start = ease(m.start, now.start ?? 0, eyeMs);
	// An arm keeps to where it was as it comes down.
	if (now.arm !== undefined) m.arm = ease(m.arm ?? now.arm, now.arm, eyeMs);
	else if (m.on === 0) m.arm = null;
}

/** `m` as a pose has it, less `taken` (0 to 1): what of the body something that comes first has. */
export function regardOf(m: Minding, taken = 0): Regard {
	const k = clamp(1 - taken);
	return {
		on: m.on * k,
		eye: m.eye * k,
		head: m.head * k,
		heed: m.heed * k,
		lost: m.lost * k,
		start: m.start * k,
		arm: m.arm
	};
}
export const NO_REGARD: Regard = regardOf(mindsNothing());
