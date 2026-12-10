/**
 * Minmei's tape in the HUD (#548, David: "if the player has picked up the
 * minmei disc, it should show in the UI"). While the pilot carries the tape
 * (core/cassette, #450) a row in the instruments' panel says so, from the
 * moment it is taken until it goes into the stereo, on foot and back in the
 * machine alike. The run's end hides the panel with it (style.css body.ended).
 *
 * The look is a ui taste guess: a row like the meters' (Decisions/0011's Cel
 * cockpit), a TAPE label, a phosphor line-drawn cassette and MINMEI in amber.
 * No likeness, no song: an object and a name. The card's B is #450's first
 * mark, a small cream-labelled cassette shell (Options > Experimental > Tape
 * in the HUD). `?tapehud=off` is the kill switch; `?tapeshow=1` shows it
 * without the tape, for a capture. The markup is in index.html #tape, the
 * look in style.css and ui/theme.css.
 */
import type { CassettePhase } from '../../core/cassette/cassette';

/** The row in the panel's language (what ships), or #450's cassette shell. */
export type TapeHudLook = 'row' | 'shell';

/** `?tapehud=shell` for the card's B; null for `?tapehud=off`, the kill switch. */
export function pickTapeHud(search: string): TapeHudLook | null {
	const raw = new URLSearchParams(search).get('tapehud')?.trim().toLowerCase();
	if (raw === 'off') return null;
	return raw === 'shell' ? 'shell' : 'row';
}

/** `?tapeshow=1`: the mark on screen without the tape, for a capture or a card. */
export function tapeForced(search: string): boolean {
	return new URLSearchParams(search).get('tapeshow')?.trim() === '1';
}

/** Whether the mark is on screen: the tape in the pilot's hand, while the run goes on. */
export function tapeShown(
	phase: CassettePhase | null | undefined,
	{ ended = false, forced = false }: { ended?: boolean; forced?: boolean } = {}
): boolean {
	if (ended) return false;
	return forced || phase === 'carried';
}

/** The element the mark writes to (a fake one in the tests). */
type El = Pick<HTMLElement, 'hidden' | 'dataset'>;

/**
 * The mark on `el` (index.html #tape), hidden until the first update that
 * shows it. Null `el` (the kill switch) makes a mark that does nothing.
 * Writes only when it changes, so a steady frame touches no DOM.
 */
export function createTapeMark(el: El | null, look: TapeHudLook) {
	if (el) {
		el.hidden = true;
		el.dataset['look'] = look;
	}
	let on = false;
	return {
		update(shown: boolean) {
			if (!el || shown === on) return;
			on = shown;
			el.hidden = !shown;
		},
		/** Whether it is on screen now: the pickup word flies into it (#488). */
		shown: () => !!el && on
	};
}
