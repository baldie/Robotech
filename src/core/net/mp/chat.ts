/**
 * Chat's filter and limits (multiplayer phase 3, slice 1, #2239; spec
 * section 7.3): pure functions the room calls on every `say`. Chat is not sim
 * state: it rides the room's messages beside the snapshots and never touches
 * the step.
 */
import { cleanText, starWords } from './names';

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
export function cleanChat(raw: unknown): string {
	return typeof raw === 'string' ? starWords(cleanText(raw, CHAT_MAX)) : '';
}

/** The room's tick rate. */
const TICKS_A_SECOND = 60;

/** A seat's token bucket for `say`, on the room's 60 Hz tick. */
export interface SayBucket {
	readonly tokens: number;
	/** The room tick the tokens were counted at. */
	readonly at: number;
}

/** A full bucket at `tick`. */
export function sayBucket(tick: number): SayBucket {
	return { tokens: SAY_BURST, at: tick };
}

/** One `say` (or quick phrase, #2240) at `tick`: taken when a token is there, else refused (the line is dropped). */
export function takeSay(bucket: SayBucket, tick: number): { ok: boolean; bucket: SayBucket } {
	return takeToken(bucket, tick, SAY_PER_SECOND, SAY_BURST);
}

/** A token bucket refilled at `perSecond` on the room's tick, holding at most `burst`. */
export function takeToken(
	bucket: SayBucket,
	tick: number,
	perSecond: number,
	burst: number
): { ok: boolean; bucket: SayBucket } {
	const filled = Math.min(
		burst,
		bucket.tokens + (Math.max(0, tick - bucket.at) * perSecond) / TICKS_A_SECOND
	);
	// A whisker under one is one: a second of ticks adds up in floating point.
	if (filled < 1 - 1e-9) return { ok: false, bucket: { tokens: filled, at: tick } };
	return { ok: true, bucket: { tokens: Math.max(0, filled - 1), at: tick } };
}
