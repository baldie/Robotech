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
 *
 * Beside it, the countdown (#1969, David: "a countdown next to the musical
 * note above the Intruders head"): whole seconds till the song lets it go,
 * read off its record in core (core/cassette `raptureCountdown`), in the
 * note's pink, blinking for the last 3 seconds. Taste call (taste:ui, a guess
 * from the ticket's spec, not yet seen by David).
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
	/** Its countdown's text (#1969), and whether it blinks. */
	readonly count?: { textContent: string | null };
	readonly dataset?: { blink?: string };
}

interface Slot {
	el: El;
	left: string;
	top: string;
	count: string;
	blink: boolean;
}

/** A note's countdown (#1969): core/cassette `raptureCountdown`. */
export interface SongCount {
	readonly seconds: number;
	readonly blink: boolean;
}

/** On screen: in front of the camera and inside the view. */
const onScreen = (at: Projected) => !at.behind && Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1;

export function createSongMarks(make: () => El) {
	const pool: Slot[] = [];
	return {
		/**
		 * One note over each point, projected (over a held foe's head), with
		 * its countdown, `counts[i]` (#1969); the rest hidden.
		 */
		update(points: readonly Projected[], counts: readonly (SongCount | null)[] = []) {
			const shown = points
				.map((at, i) => ({ at, count: counts[i] ?? null }))
				.filter((p) => onScreen(p.at));
			while (pool.length < shown.length) {
				const el = make();
				el.hidden = true;
				pool.push({ el, left: '', top: '', count: '', blink: false });
			}
			pool.forEach((slot, i) => {
				const at = shown[i]?.at;
				if (!at) {
					if (!slot.el.hidden) slot.el.hidden = true;
					return;
				}
				const c = shown[i]!.count;
				const count = c ? String(c.seconds) : '';
				if (count !== slot.count && slot.el.count) slot.el.count.textContent = slot.count = count;
				const blink = !!c?.blink;
				if (blink !== slot.blink && slot.el.dataset) {
					slot.blink = blink;
					if (blink) slot.el.dataset.blink = '';
					else delete slot.el.dataset.blink;
				}
				if (slot.el.hidden) slot.el.hidden = false;
				const left = ((at.x + 1) / 2) * 100 + '%';
				const top = ((1 - at.y) / 2) * 100 + '%';
				if (left !== slot.left) slot.el.style.left = slot.left = left;
				if (top !== slot.top) slot.el.style.top = slot.top = top;
			});
		},
		/** The countdowns showing, in order (for the tests and a headless check, #1969). */
		counts(): string[] {
			return pool.filter((s) => !s.el.hidden && s.count).map((s) => s.count);
		},
		/** How many notes are up (for the tests and the page's data attribute). */
		shown(): number {
			return pool.filter((s) => !s.el.hidden).length;
		}
	};
}

/** A note's element on `parent`, made in the page. */
export function songMarkElement(parent: HTMLElement) {
	return (): El => {
		const doc = parent.ownerDocument;
		const el = doc.createElement('div');
		el.className = 'song-mark';
		el.setAttribute('aria-hidden', 'true');
		// The glyph in its own box, so its bob never moves the placement.
		el.append(doc.createElement('span'));
		// Its countdown beside it (#1969).
		const count = doc.createElement('b');
		count.className = 'song-count';
		el.append(count);
		parent.append(el);
		return Object.assign(el, { count });
	};
}
