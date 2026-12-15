/**
 * A pink musical note over every Zentraedi Minmei's song holds (#761, from
 * David: "when the intruders are mezmerized, there should be a pink musical
 * note above their head"). It shows from the moment the song takes it
 * (core/cassette `transfix`) until it wakes: shot, shaken off (a boss), or the
 * stereo destroyed (core/run `silenceStereo`). In the cutscene and in play,
 * flying or on foot, for the lead and every escort of a wave.
 *
 * Like the ? and ! (#449, alertMark) it rides the foe in the world, over its
 * head, only while it is on screen: no edge arrow. One element per held foe,
 * pooled. While the note shows, the ? or ! over that foe gives way to it.
 *
 * Taste call (taste:ui, #761; a guess, not yet seen by David, for a card):
 * an eighth note drawn in SVG (never the emoji font, which differs
 * by device), the cassette's pink #ffa3e6 ink-outlined like the shop marks
 * (#690), 2.6 rem (the ? is 2.6 rem), bobbing and swaying gently on twos (still with reduced motion). The
 * look is in src/ui/theme.css, the place in style.css. `?songnote=off` is the
 * kill switch.
 */
import { spellbound } from '../../core/cassette/cassette';
import { leadAlive, type Lead } from '../../core/guide/lead';
import type { Projected } from './targetMarker';

/** How far over a foe's position the note floats (m): the ? and !'s height. */
export const SONG_NOTE_OVER = 13;

/** False for `?songnote=off`, the kill switch. */
export function pickSongNote(search: string): boolean {
	const raw = new URLSearchParams(search).get('songnote')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Whether `foe` wears the note: alive and in the song's hold (held, or a boss reeling). */
export const songNoted = (foe: Lead | null | undefined): foe is Lead =>
	!!foe && leadAlive(foe) && spellbound(foe);

/** The element a note writes to (a fake one in the tests). */
interface El {
	hidden: HTMLElement['hidden'];
	readonly style: { left: string; top: string };
}

interface Slot {
	el: El;
	left: string;
	top: string;
}

/** On screen: in front of the camera and inside the view. */
const onScreen = (at: Projected) => !at.behind && Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1;

export function createSongMarks(make: () => El) {
	const pool: Slot[] = [];
	return {
		/** One note over each point, projected (over a held foe's head); the rest hidden. */
		update(points: readonly Projected[]) {
			const shown = points.filter(onScreen);
			while (pool.length < shown.length) {
				const el = make();
				el.hidden = true;
				pool.push({ el, left: '', top: '' });
			}
			pool.forEach((slot, i) => {
				const at = shown[i];
				if (!at) {
					if (!slot.el.hidden) slot.el.hidden = true;
					return;
				}
				if (slot.el.hidden) slot.el.hidden = false;
				const left = ((at.x + 1) / 2) * 100 + '%';
				const top = ((1 - at.y) / 2) * 100 + '%';
				if (left !== slot.left) slot.el.style.left = slot.left = left;
				if (top !== slot.top) slot.el.style.top = slot.top = top;
			});
		},
		/** How many notes are up (for the tests and the page's data attribute). */
		shown(): number {
			return pool.filter((s) => !s.el.hidden).length;
		}
	};
}

/** A note's element on `parent`, made in the page. */
export function songMarkElement(parent: HTMLElement) {
	return (): HTMLElement => {
		const el = parent.ownerDocument.createElement('div');
		el.className = 'song-mark';
		el.setAttribute('aria-hidden', 'true');
		// The glyph in its own box, so its bob never moves the placement.
		el.append(parent.ownerDocument.createElement('span'));
		parent.append(el);
		return el;
	};
}
