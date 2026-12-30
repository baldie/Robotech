/**
 * The ? and ! over a Zentraedi that has heard or spotted you (#449). Symbols,
 * not words (#187). The enemy shows that it heard you; the HUD does not
 * (David rejected a ripple round the player), so this rides the intruder in
 * the world, and only while it is on screen: no edge arrow, no other HUD.
 *
 * Kept apart from the HUD's bars and markers: its own elements, its own rules.
 * One over the lead and one over each escort that noticed you (#2086).
 * The look, in src/ui/theme.css, is David's pick on #469: Plain, the glyph
 * alone, ink-outlined, amber ? and red-pink !. The ! is drawn wide and heavy
 * so a bare stroke still reads at range.
 */
import { allFoes, type FoeHolder } from '../../core/body/foes';
import { buried, scoutUp, type Scout } from '../../core/earth/scout';
import type { Awareness } from '../../core/guide/alert';
import { leadAlive, tellOf, type Lead } from '../../core/guide/lead';
import type { Projected } from './targetMarker';

/** How long the ! stays up once it has spotted you, ms: then the charge speaks for itself. */
export const SPOTTED_SHOW_MS = 1300;

/**
 * How long the ? stays up once it has come up, ms (#3848). Timed from when the
 * mark first showed, not from `alert.ms`, which restarts each time the foe
 * hears you again: a running engine would keep the ? up for good. The foe's own
 * search runs on (`heardMs`: 9 s by default, up to 60 s for an Invid); only the
 * mark clears sooner.
 */
export const HEARD_SHOW_MS = 4500;

/**
 * The marks' own clock (#3848): when each foe's ? first came up, on the run's
 * clock, by key. View only; the foe's alert is never touched.
 */
export function createMarkAges() {
	let since = new Map<string, number>();
	let seen = new Map<string, number>();
	return {
		/** Call once a frame before the glyphs are read. */
		frame() {
			since = seen;
			seen = new Map();
		},
		/** The glyph for `key` at run clock `now`. */
		glyph(key: string, state: Awareness | null, msInState: number, now: number): '?' | '!' | null {
			if (state !== 'heard') return alertGlyph(state, msInState);
			const from = since.get(key) ?? seen.get(key) ?? now;
			seen.set(key, from);
			return now - from < HEARD_SHOW_MS ? '?' : null;
		}
	};
}

/** The mark to show: `?` while it searches (see `createMarkAges` for how long), `!` for a while after it spots you, else none. */
export function alertGlyph(state: Awareness | null, msInState: number): '?' | '!' | null {
	if (state === 'heard') return '?';
	if (state === 'spotted' && msInState < SPOTTED_SHOW_MS) return '!';
	return null;
}

export type MarkAges = ReturnType<typeof createMarkAges>;

/** A foe's mark: which foe, and its glyph. */
export interface AlertMarkOf {
	readonly foe: Lead;
	readonly glyph: '?' | '!';
}

/**
 * The marks to draw this frame, read off `run` (#2086): a ? or ! over the lead
 * and over each escort of a wave that heard or spotted you, as the sting plays
 * for each (#972). A foe the song holds (`held`, songMark) shows its note
 * instead (#761).
 */
export function alertMarks(
	run: FoeHolder,
	held: readonly Lead[],
	ages: MarkAges = createMarkAges(),
	now = 0
): AlertMarkOf[] {
	const marks: AlertMarkOf[] = [];
	for (const [i, foe] of allFoes(run).entries()) {
		if (!leadAlive(foe) || held.includes(foe)) continue;
		const alert = tellOf(foe)?.alert;
		const glyph = alert ? ages.glyph(`f${foe.id ?? i}`, alert.state, alert.ms, now) : null;
		if (glyph) marks.push({ foe, glyph });
	}
	return marks;
}

/** The same over each Invid Scout (#2895) that has its quarry, or is looking for it, less those `hidden`, or under the ground (#3425): that shows in the ground. */
export function scoutMarks(
	scouts: readonly Scout[] | undefined,
	hidden: (scout: Scout) => boolean = () => false,
	ages: MarkAges = createMarkAges(),
	now = 0
): { readonly scout: Scout; readonly glyph: '?' | '!' }[] {
	return (scouts ?? []).flatMap((scout) => {
		const glyph =
			scoutUp(scout) && !buried(scout) && !hidden(scout)
				? ages.glyph(`s${scout.id}`, scout.alert.state, scout.alert.ms, now)
				: null;
		return glyph ? [{ scout, glyph }] : [];
	});
}

/** On screen: in front of the camera and inside the view. */
const onScreen = (at: Projected) => !at.behind && Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1;

interface Slot {
	readonly mark: HTMLElement;
	readonly face: HTMLElement;
	shown: string | null;
	left: string;
	top: string;
}

/** One element per mark showing, pooled, like the song's notes. */
export function createAlertMarks(parent: HTMLElement) {
	const pool: Slot[] = [];
	const make = (): Slot => {
		const mark = document.createElement('div');
		mark.className = 'alert-mark';
		mark.setAttribute('aria-hidden', 'true');
		mark.hidden = true;
		// The glyph sits in its own box, so the ! can be widened without touching
		// the mark's placement or its pop.
		const face = document.createElement('span');
		mark.append(face);
		parent.append(mark);
		return { mark, face, shown: null, left: '', top: '' };
	};
	return {
		/** Each glyph at its point over a foe's head, projected; the off-screen ones and the rest hidden. */
		update(marks: readonly { glyph: '?' | '!'; at: Projected }[]) {
			const shown = marks.filter((m) => onScreen(m.at));
			while (pool.length < shown.length) pool.push(make());
			pool.forEach((slot, i) => {
				const m = shown[i];
				if (!m) {
					if (!slot.mark.hidden) slot.mark.hidden = true;
					slot.shown = null;
					return;
				}
				const { mark, face } = slot;
				if (m.glyph !== slot.shown) {
					slot.shown = m.glyph;
					face.textContent = m.glyph;
					mark.dataset['glyph'] = m.glyph === '!' ? 'spotted' : 'heard';
					// Pops in afresh each time it changes.
					mark.classList.remove('pop');
					void mark.offsetWidth;
					mark.classList.add('pop');
				}
				mark.hidden = false;
				const left = ((m.at.x + 1) / 2) * 100 + '%';
				const top = ((1 - m.at.y) / 2) * 100 + '%';
				if (left !== slot.left) mark.style.left = slot.left = left;
				if (top !== slot.top) mark.style.top = slot.top = top;
			});
		}
	};
}
