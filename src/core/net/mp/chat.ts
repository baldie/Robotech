/**
 * Chat's filter and limits (multiplayer phase 3, slice 1, #2239; spec
 * section 7.3): pure functions the room calls on every `say`. Chat is not sim
 * state: it rides the room's messages beside the snapshots and never touches
 * the step.
 */

/** A line's length after cleaning, in characters. */
export const CHAT_MAX = 80;
/** How long a `say` may be on the wire, before cleaning cuts it to `CHAT_MAX`. */
export const CHAT_WIRE_MAX = 400;
/** Chat lines a page keeps for its log (#2239, spec section 7.3). */
export const LOG_LINES = 8;
/** Lines a second a seat may say, on average. */
export const SAY_PER_SECOND = 1;
/** Lines a seat may say at once, after a quiet spell. */
export const SAY_BURST = 2;

/**
 * A line as the room passes it on: the name rules on characters (#2217), cut
 * to `CHAT_MAX`, listed whole words starred. Empty when nothing is left.
 */
export function cleanChat(_raw: unknown): string {
	return '?'; // Stub (#2239 test-first): the cleaning lands with its code.
}

/** A seat's token bucket for `say`, on the room's 60 Hz tick. */
export interface SayBucket {
	readonly tokens: number;
	/** The room tick the tokens were counted at. */
	readonly at: number;
}

/** A full bucket at `tick`. */
export function sayBucket(tick: number): SayBucket {
	return { tokens: 0, at: tick };
}

/** One `say` at `tick`: taken when a token is there, else refused (the line is dropped). */
export function takeSay(bucket: SayBucket, tick: number): { ok: boolean; bucket: SayBucket } {
	return { ok: false, bucket: { ...bucket, at: tick } }; // Stub (#2239 test-first).
}
