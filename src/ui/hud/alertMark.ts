/**
 * The ? and ! over a Zentraedi that has heard or spotted you (#449). Symbols,
 * not words (#187). The enemy shows that it heard you; the HUD does not
 * (David rejected a ripple round the player), so this rides the intruder in
 * the world, and only while it is on screen: no edge arrow, no other HUD.
 *
 * Kept apart from the HUD's bars and markers: its own element, its own rules.
 * The look is in src/ui/theme.css; two to choose between for the card
 * (taste:ui), in Options > Experimental > Alert marks:
 * - badge (A, the guess): the glyph in an inked tag with a point, like a
 *   speech bubble: it reads at range on any facade;
 * - plain (B): the glyph alone, ink-outlined, amber ? and red !; the ! thins
 *   out at range.
 */
import type { Awareness } from '../../core/guide/alert';
import type { Projected } from './targetMarker';

export type AlertLook = 'plain' | 'badge';

/** `?alertmark=plain` (Options > Experimental, #449); the tag otherwise. */
export function pickAlertLook(search: string): AlertLook {
	return new URLSearchParams(search).get('alertmark')?.trim().toLowerCase() === 'plain'
		? 'plain'
		: 'badge';
}

/** How long the ! stays up once it has spotted you, ms: then the charge speaks for itself. */
export const SPOTTED_SHOW_MS = 2600;

/** The mark to show: `?` while it searches, `!` for a while after it spots you, else none. */
export function alertGlyph(state: Awareness | null, msInState: number): '?' | '!' | null {
	if (state === 'heard') return '?';
	if (state === 'spotted' && msInState < SPOTTED_SHOW_MS) return '!';
	return null;
}

export function createAlertMark(parent: HTMLElement, look: AlertLook) {
	const mark = document.createElement('div');
	mark.id = 'alert-mark';
	mark.className = look;
	mark.setAttribute('aria-hidden', 'true');
	mark.hidden = true;
	parent.append(mark);
	let shown: string | null = null;
	let left = '',
		top = '';
	return {
		/** `at`: the point over its head, projected; null when there is no intruder or it is off screen. */
		update(glyph: '?' | '!' | null, at: Projected | null) {
			const visible =
				glyph !== null && at !== null && !at.behind && Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1;
			if (!visible) {
				if (!mark.hidden) mark.hidden = true;
				shown = null;
				return;
			}
			if (glyph !== shown) {
				shown = glyph;
				mark.textContent = glyph;
				mark.dataset['glyph'] = glyph === '!' ? 'spotted' : 'heard';
				// Pops in afresh each time it changes.
				mark.classList.remove('pop');
				void mark.offsetWidth;
				mark.classList.add('pop');
			}
			mark.hidden = false;
			const nextLeft = ((at.x + 1) / 2) * 100 + '%';
			const nextTop = ((1 - at.y) / 2) * 100 + '%';
			if (nextLeft !== left) mark.style.left = left = nextLeft;
			if (nextTop !== top) mark.style.top = top = nextTop;
		}
	};
}
