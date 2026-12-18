/**
 * The ? and ! over a Zentraedi that has heard or spotted you (#449). Symbols,
 * not words (#187). The enemy shows that it heard you; the HUD does not
 * (David rejected a ripple round the player), so this rides the intruder in
 * the world, and only while it is on screen: no edge arrow, no other HUD.
 *
 * Kept apart from the HUD's bars and markers: its own element, its own rules.
 * The look, in src/ui/theme.css, is David's pick on #469: Plain, the glyph
 * alone, ink-outlined, amber ? and red-pink !. The ! is drawn wide and heavy
 * so a bare stroke still reads at range.
 */
import type { FoeHolder } from '../../core/body/foes';
import type { Awareness } from '../../core/guide/alert';
import { leadAlive, type Lead } from '../../core/guide/lead';
import type { Projected } from './targetMarker';

/** How long the ! stays up once it has spotted you, ms: then the charge speaks for itself. */
export const SPOTTED_SHOW_MS = 2600;

/** The mark to show: `?` while it searches, `!` for a while after it spots you, else none. */
export function alertGlyph(state: Awareness | null, msInState: number): '?' | '!' | null {
	if (state === 'heard') return '?';
	if (state === 'spotted' && msInState < SPOTTED_SHOW_MS) return '!';
	return null;
}

/** A foe's mark: which foe, and its glyph. */
export interface AlertMarkOf {
	readonly foe: Lead;
	readonly glyph: '?' | '!';
}

/**
 * The marks to draw this frame, read off `run`: the lead's ? or !, unless
 * the song holds it (`held`, songMark), when its note shows instead (#761).
 */
export function alertMarks(run: FoeHolder, held: readonly Lead[]): AlertMarkOf[] {
	const lead = leadAlive(run.lead) ? run.lead : null;
	const alert = lead && !held.includes(lead) ? lead.roam?.alert : undefined;
	const glyph = alert ? alertGlyph(alert.state, alert.ms) : null;
	return lead && glyph ? [{ foe: lead, glyph }] : [];
}

export function createAlertMark(parent: HTMLElement) {
	const mark = document.createElement('div');
	mark.id = 'alert-mark';
	mark.setAttribute('aria-hidden', 'true');
	mark.hidden = true;
	// The glyph sits in its own box, so the ! can be widened without touching
	// the mark's placement or its pop.
	const face = document.createElement('span');
	mark.append(face);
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
				face.textContent = glyph;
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
