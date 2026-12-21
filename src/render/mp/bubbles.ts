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
export function bubbleMs(text: string): number {
	return BUBBLE_MS + BUBBLE_MS_A_CHARACTER * [...text].length;
}

export interface Bubbles {
	/** `id` said `text` at `nowMs`: its bubble, replacing any it had. */
	say(id: SeatId, text: string, nowMs: number): void;
	/** The line over `id`'s head at `nowMs`, or null. */
	at(id: SeatId, nowMs: number): string | null;
}

export function createBubbles(): Bubbles {
	const lines = new Map<SeatId, { text: string; until: number }>();
	return {
		say(id, text, nowMs) {
			lines.set(id, { text, until: nowMs + bubbleMs(text) });
		},
		at(id, nowMs) {
			const line = lines.get(id);
			if (!line) return null;
			if (nowMs < line.until) return line.text;
			lines.delete(id);
			return null;
		}
	};
}
