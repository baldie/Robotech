/**
 * The typing marker (multiplayer phase 3, slice 2, #2240; spec section 7.3):
 * three dots over a player's head from their first keystroke until they send,
 * cancel or type nothing for 10 s. Not sim state: it rides the room's
 * messages beside the snapshots and never touches the step.
 *
 * `typing` goes up on its edges only (started, stopped). The page paces its
 * own edges (`createTypingSender`) so it never trips the room's cap of two a
 * second (`takeTyping`), which the room enforces on every seat, dropping
 * whatever is over it without a word.
 */
import { takeToken, type SayBucket } from './chat';

/** Nothing typed for this long and the dots go, though the field is still open. */
export const TYPING_IDLE_MS = 10_000;
/** Typing edges a second a seat may send, on average (the room's cap). */
export const TYPING_PER_SECOND = 2;
/** Typing edges a seat may send at once. */
export const TYPING_BURST = 2;
/**
 * The page's own least gap between two edges: past the room's half second, so
 * a page's edges are never over the cap, whatever the pipe does to them.
 */
export const TYPING_GAP_MS = 600;

/**
 * Whether this page's player is typing: the field open, a key typed in it,
 * and the last one under `TYPING_IDLE_MS` ago.
 */
export function isTyping(open: boolean, lastKeyMs: number | null, nowMs: number): boolean {
	return open && lastKeyMs !== null && nowMs - lastKeyMs < TYPING_IDLE_MS;
}

/** A full typing bucket at room tick `tick`. */
export function typingBucket(tick: number): SayBucket {
	return { tokens: TYPING_BURST, at: tick };
}

/** One typing edge at room tick `tick`: taken when a token is there, else refused (dropped). */
export function takeTyping(bucket: SayBucket, tick: number): { ok: boolean; bucket: SayBucket } {
	return takeToken(bucket, tick, TYPING_PER_SECOND, TYPING_BURST);
}

/** The page's side: which edge to send now, if any. */
export interface TypingSender {
	/**
	 * Called with whether the player is typing at `nowMs` (each frame, and at
	 * once on send or cancel): the state to send now, or null when the room
	 * already has it or the last edge was too recent (it goes on a later call).
	 */
	update(on: boolean, nowMs: number): boolean | null;
	/** The room forgot this seat's state (seated again): it starts as not typing. */
	reset(): void;
	/** This page's line landed: the room ended its typing, so it is not typing now (the pace stands). */
	said(): void;
}

export function createTypingSender(): TypingSender {
	let sent = false;
	let sentAt = -Infinity;
	return {
		update(on, nowMs) {
			if (on === sent) return null;
			if (nowMs - sentAt < TYPING_GAP_MS && nowMs >= sentAt) return null;
			sent = on;
			sentAt = nowMs;
			return on;
		},
		reset() {
			sent = false;
			sentAt = -Infinity;
		},
		said() {
			sent = false;
		}
	};
}
