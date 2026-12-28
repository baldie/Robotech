/**
 * Minmei's disc on screen while the pilot carries it (#548). David: "if the
 * player has picked up the minmei disc, it should show in the UI", and on the
 * #555 card: "call it minmei's disc to avoid 'cassette'. it should look like
 * a 2d version of the holodisc that gets picked up. and it should not live
 * inside the HUD, it should be just outside the hud perhaps above it hugging
 * the left".
 *
 * So: a flat drawing of the pickup itself (the #539 `tape` kit, David's
 * "Holotape": a cream frame round a pink panel, a grey reel at one corner,
 * the IDOL label on its spine), traced from the kit's own renders in its
 * own colours, with IDOL'S DISC beside it (MINMEI until David's new names,
 * #3479). It stands just above the
 * instruments' panel, on its left edge, from the moment the disc is taken
 * (core/cassette's `carried`) until it goes into the stereo. It is the
 * pilot's, not the Veritech's telemetry (#552), so it stays on foot. The run's
 * end hides it. No likeness, no song: an object and a name.
 *
 * `?dischud=off` is the kill switch (`?tapehud=off`, its first word, still
 * works); `?discshow=1` shows it without the disc, for a capture. The markup
 * is index.html #disc, the place style.css, the look ui/theme.css.
 */
import type { CassettePhase } from '../../core/cassette/cassette';

/** What a player reads: "disc", never "cassette" or "tape" (David, #555). */
export const DISC_NAME = "Idol's disc";

/** False for `?dischud=off` (or `?tapehud=off`), the kill switch. */
export function pickDiscHud(search: string): boolean {
	const params = new URLSearchParams(search);
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	const off = (word: string) => params.get(word)?.trim().toLowerCase() === 'off';
	return !off('dischud') && !off('tapehud');
}

/** `?discshow=1` (or `?tapeshow=1`): the mark on screen without the disc, for a capture. */
export function discForced(search: string): boolean {
	const params = new URLSearchParams(search);
	return params.get('discshow')?.trim() === '1' || params.get('tapeshow')?.trim() === '1';
}

/**
 * Whether the mark is on screen: the disc in the pilot's hand, while the run
 * goes on. Nothing about where the pilot is (on foot or in the machine) counts.
 */
export function discShown(
	phase: CassettePhase | null | undefined,
	{ ended = false, forced = false }: { ended?: boolean; forced?: boolean } = {}
): boolean {
	if (ended) return false;
	return forced || phase === 'carried';
}

/** The element the mark writes to (a fake one in the tests). */
type El = Pick<HTMLElement, 'hidden'>;

/**
 * The mark on `el` (index.html #disc), hidden until the first update that
 * shows it. Null `el` (the kill switch) makes a mark that does nothing.
 * Writes only when it changes, so a steady frame touches no DOM.
 */
export function createDiscMark(el: El | null) {
	if (el) el.hidden = true;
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

/** What the panel's height is kept as, for the mark to stand on it (style.css #disc). */
export const PANEL_HEIGHT_VAR = '--instruments-height';

/**
 * Keeps `PANEL_HEIGHT_VAR` on `root` at `panel`'s height, px, so the mark
 * stands just above the instruments' panel however tall it is: meters on or
 * off, on foot or in the machine, a wrapped hint on a phone.
 */
export function trackPanelHeight(
	panel: HTMLElement,
	root: HTMLElement,
	Observer: typeof ResizeObserver | undefined = globalThis.ResizeObserver
): void {
	const write = () => {
		const h = `${Math.round(panel.offsetHeight)}px`;
		if (root.style.getPropertyValue(PANEL_HEIGHT_VAR) !== h)
			root.style.setProperty(PANEL_HEIGHT_VAR, h);
	};
	write();
	if (Observer) new Observer(write).observe(panel);
}
