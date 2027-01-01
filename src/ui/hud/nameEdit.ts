/**
 * The high-score name, edited without a keyboard (#1589): a pad's stick or
 * d-pad, arcade style. Up and down turn the letter under the caret, left and
 * right move it, X takes the letter before it out. Pure, so it is tested.
 */
import { NAME_MAX } from '../../core/score/vulgar';

/** The letters up and down turn through, a space first. */
export const PAD_LETTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';

export interface NameEdit {
	readonly text: string;
	/** Where the caret is: the letter it is on, or the text's end. */
	readonly caret: number;
}

export type NameEditAct = 'up' | 'down' | 'left' | 'right' | 'delete';

export function padEdit(edit: NameEdit, act: NameEditAct): NameEdit {
	const chars = [...edit.text];
	const caret = Math.max(0, Math.min(edit.caret, chars.length));
	switch (act) {
		case 'left':
			return { text: edit.text, caret: Math.max(0, caret - 1) };
		case 'right':
			// The end is a place to add a letter, while there is room for one.
			return { text: edit.text, caret: Math.min(caret + 1, chars.length, NAME_MAX - 1) };
		case 'delete': {
			const at = caret > 0 ? caret - 1 : 0;
			if (chars.length === 0) return { text: '', caret: 0 };
			chars.splice(at, 1);
			return { text: chars.join(''), caret: at };
		}
		case 'up':
		case 'down': {
			if (caret >= NAME_MAX) return { text: edit.text, caret };
			const now = PAD_LETTERS.indexOf((chars[caret] ?? ' ').toUpperCase());
			const n = PAD_LETTERS.length;
			const next = PAD_LETTERS[((now < 0 ? 0 : now) + (act === 'up' ? 1 : -1) + n) % n]!;
			chars[caret] = next;
			return { text: chars.join(''), caret };
		}
	}
}

/**
 * The name the entry opens with: the multiplayer name if one is stored, else
 * the last name entered, else nothing. Cut to the name's length.
 */
export function prefillName(mpName: string | null, lastName: string | null): string {
	const pick = [mpName, lastName].map((s) => (s ?? '').trim()).find((s) => s !== '') ?? '';
	return [...pick].slice(0, NAME_MAX).join('');
}

/** Pad buttons and axes the letter editor reads beyond the menu's (core/input/menu). */
const PAD_LEFT = 14;
const PAD_RIGHT = 15;
const PAD_DELETE = 2;
const STICK_X = 0;

/** A pad's fresh presses left, right and on X, as `createPadMenu` has those up and down: one held fires once. */
export function createPadEdits() {
	const held = new Set<string>();
	return {
		poll(pads: readonly (Gamepad | null)[]): ('left' | 'right' | 'delete')[] {
			const now = new Set<'left' | 'right' | 'delete'>();
			for (const p of pads) {
				if (!p || p.connected === false || p.mapping !== 'standard') continue;
				const x = p.axes[STICK_X] ?? 0;
				const limit = (k: string) => (held.has(k) ? 0.3 : 0.6);
				if (p.buttons[PAD_LEFT]?.pressed || x <= -limit('left')) now.add('left');
				if (p.buttons[PAD_RIGHT]?.pressed || x >= limit('right')) now.add('right');
				if (p.buttons[PAD_DELETE]?.pressed) now.add('delete');
			}
			const fresh = [...now].filter((k) => !held.has(k));
			held.clear();
			for (const k of now) held.add(k);
			return fresh;
		}
	};
}
