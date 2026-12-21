/**
 * The chat field's rules (#2239, spec section 7.3), apart from the page so
 * they can be tested: which key opens, sends or cancels, when a pad press
 * lets the player out, when the log dims, and how a line is drawn (only ever
 * as text).
 */
import type { ChatLine } from '../../core/net/mp/client';

/** The log dims after this long without a new line, unless the field is open. */
export const LOG_DIM_MS = 15_000;

export type ChatKey = 'open' | 'send' | 'cancel' | null;

/**
 * What a key does to chat. Enter opens the field only in a world (single
 * player, and the title before any world, keep Enter as it was); while open,
 * Enter sends and Escape cancels, and every other key is the field's.
 */
export function chatKey(_state: { open: boolean; inWorld: boolean }, _key: string): ChatKey {
	return null; // Stub (#2239 test-first).
}

/**
 * Whether a pad lets the player out of the field: a button pressed now that
 * was not pressed last look. A pad has no text, so any new press closes it,
 * and a button already held when the field opened does not.
 */
export function padLeaves(_before: readonly boolean[] | null, _now: readonly boolean[]): boolean {
	return false; // Stub (#2239 test-first).
}

/** Whether the log is dimmed: quiet for `LOG_DIM_MS` and the field shut. */
export function logDim(_nowMs: number, _lastLineMs: number | null, _open: boolean): boolean {
	return false; // Stub (#2239 test-first).
}

/** Draws the log's lines into `list`, one row each: a colour dot, the name in white, the line, all as text. */
export function drawLog(_list: HTMLElement, _lines: readonly ChatLine[]): void {
	// Stub (#2239 test-first).
}
