/**
 * What a page is sent of an Invid's mind (#4065, net/view): how its body should look, and none
 * of what it goes by. What it sensed, what it is used to and where it thinks a thing is stay
 * with the server, as the ledger does: a page could be read for where something is hidden.
 * A bearing stays, as it is to be seen anyway from the way the eye points.
 *
 * `expressionOf` reads it off a page's Invid as off the run's own, with any tick.
 */
import type { Scout } from '../scout';
import { expressionOf, type Expression } from './expression';

export interface Shows extends Expression {
	/** Ticks since it got to what it went to look at. Absent: it has not. */
	readonly there?: number;
}

/** `scouts` as a page has them, the colony at `tick`. One with nothing to say for itself has no `shows`. */
export function shown(scouts: readonly Scout[], tick: number): readonly Scout[] {
	return scouts.map((s) => {
		if (!s.senses && !s.attention) return s;
		const { senses: _, attention, ...rest } = s;
		void _;
		const says = expressionOf(s, tick);
		if (!says || says.mood === 'quiet') return rest;
		const { there } = attention?.doing ?? {};
		return { ...rest, shows: { ...says, ...(there === undefined ? {} : { there: tick - there }) } };
	});
}
