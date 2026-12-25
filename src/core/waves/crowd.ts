/**
 * A bigger fight for more players (#3034; multiplayer spec section 8.3): a wave
 * has a price, by its foes' hits to kill, and what is spent on it grows by half
 * for each player past the first. What more it buys is more of the wave's own
 * mix, never a second boss. One player gets the wave as it is.
 *
 * Not all of them are in the city at once: past `alive` the rest wait outside,
 * and one comes in for each that falls (core/waves `stepWaves`). A wave that is
 * bigger than that for one player is never thinner for two.
 *
 * The numbers are section 8.3's first guesses, for David to tune by playing.
 */
import { TIERS } from '../combat/damage';
import type { Slot } from './waves';

export const CROWD = {
	/** A wave's budget is multiplied by `base + each × players`. */
	base: 0.5,
	each: 0.5,
	/** Foes in the city at once, at most... */
	alive: 6,
	/** ...and with `many` players or more. */
	aliveMany: 10,
	many: 5
} as const;

const priceOf = ({ tier }: Slot): number => TIERS[tier] / TIERS.grunt;

/** What `slots` cost: a tactical pod 1, an officer's 3, a Torrak 6, a boss 10. */
export function costOf(slots: readonly Slot[]): number {
	return slots.reduce((sum, slot) => sum + priceOf(slot), 0);
}

/** `slots`, a wave for one, as `players` meet it: itself first, then what more they are worth. */
export function crowded(slots: readonly Slot[], players: number): readonly Slot[] {
	const cost = costOf(slots);
	let left = Math.round(cost * (CROWD.base + CROWD.each * players)) - cost;
	if (players <= 1 || left <= 0) return slots;
	const edge = slots[0]?.edge;
	const pod: Slot = { role: 'tactical', tier: 'grunt', ...(edge ? { edge } : {}) };
	const kinds = slots.filter((slot) => slot.role !== 'boss');
	const out = [...slots];
	// Round and round its own kinds, each that can be paid for; a pod costs 1, so nothing is left over.
	for (let k = 0; left > 0; k++) {
		const slot = [...kinds.slice(k % kinds.length), ...kinds, pod].find((s) => priceOf(s) <= left)!;
		out.push(slot);
		left -= priceOf(slot);
	}
	return out;
}

/** How many of the wave `slots` is for one are in the city at once with `players` in it. */
export function aliveMost(slots: readonly Slot[], players: number): number {
	const most = players >= CROWD.many ? CROWD.aliveMany : CROWD.alive;
	return Math.max(slots.length, most);
}
