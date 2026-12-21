/**
 * Chat bubbles over other players (#2239, spec section 7.3): a line shows over
 * its sender's head for 4 s plus 50 ms a character, one a head (a new line
 * replaces the old). View only: it reads the lines the room passed on and the
 * frame's clock, and decides nothing in play.
 */
import type { SeatId } from '../../core/net/mp/messages';

export const BUBBLE_MS = 4000;
export const BUBBLE_MS_A_CHARACTER = 50;

/** How long a line's bubble shows. */
export function bubbleMs(_text: string): number {
	return 0; // Stub (#2239 test-first).
}

export interface Bubbles {
	/** `id` said `text` at `nowMs`: its bubble, replacing any it had. */
	say(id: SeatId, text: string, nowMs: number): void;
	/** The line over `id`'s head at `nowMs`, or null. */
	at(id: SeatId, nowMs: number): string | null;
}

export function createBubbles(): Bubbles {
	// Stub (#2239 test-first).
	return { say: () => {}, at: () => null };
}
