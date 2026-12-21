/**
 * The chat field's rules (#2239, spec section 7.3), apart from the page so
 * they can be tested: which key opens, sends or cancels, when a pad press
 * lets the player out, when the log dims, and how a line is drawn (only ever
 * as text).
 */
import type { ChatLine } from '../../core/net/mp/client';
import { tagLook } from '../../core/net/radarMark';

/** The log dims after this long without a new line, unless the field is open. */
export const LOG_DIM_MS = 15_000;

export type ChatKey = 'open' | 'send' | 'cancel' | null;

/**
 * What a key does to chat. Enter opens the field only in a world (single
 * player, and the title before any world, keep Enter as it was); while open,
 * Enter sends and Escape cancels, and every other key is the field's.
 */
export function chatKey(state: { open: boolean; inWorld: boolean }, key: string): ChatKey {
	if (!state.open) return state.inWorld && key === 'Enter' ? 'open' : null;
	if (key === 'Enter') return 'send';
	if (key === 'Escape') return 'cancel';
	return null;
}

/**
 * Whether a pad lets the player out of the field: a button pressed now that
 * was not pressed last look. A pad has no text, so any new press closes it,
 * and a button already held when the field opened does not.
 */
export function padLeaves(before: readonly boolean[] | null, now: readonly boolean[]): boolean {
	return now.some((down, i) => down && !before?.[i]);
}

/** Whether the log is dimmed: quiet for `LOG_DIM_MS` and the field shut. */
export function logDim(nowMs: number, lastLineMs: number | null, open: boolean): boolean {
	if (open) return false;
	return lastLineMs === null || nowMs - lastLineMs >= LOG_DIM_MS;
}

/** Draws the log's lines into `list`, one row each: a colour dot, the name in white, the line, all as text. */
export function drawLog(list: HTMLElement, lines: readonly ChatLine[]): void {
	list.replaceChildren(
		...lines.map((line) => {
			const row = document.createElement('div');
			row.className = 'mp-chat-line';
			const dot = document.createElement('span');
			dot.className = 'mp-chat-dot';
			dot.style.background = tagLook(line.colour).dot;
			const name = document.createElement('span');
			name.className = 'mp-chat-name';
			name.textContent = line.name;
			const text = document.createElement('span');
			text.className = 'mp-chat-text';
			text.textContent = line.text;
			row.append(dot, name, text);
			return row;
		})
	);
}

/** Quick phrase for a key on the field (#2240): stub. */
export function phraseKey(_value: string, _key: string): number | null {
	return null;
}

/** The phrase row's buttons (#2240): stub. */
export function drawPhrases(_row: HTMLElement, _pick: (id: number) => void, _keys: boolean): void {}
