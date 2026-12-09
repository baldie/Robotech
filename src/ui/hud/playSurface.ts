/**
 * No browser menu, callout or selection anywhere a finger goes during play
 * (#324). A long press on a phone belongs to the game (a held thumb is boost,
 * the mode buttons are taps), but the browser treats it as its own: Android
 * Chrome raises `contextmenu` and selects text; iOS Safari puts up its
 * callout and magnifier, and snaps a long press to the nearest selectable text
 * even when the finger is on something that is not. #320 cancelled these on
 * the Transform button alone, so a press on the canvas or near the HUD's
 * words still opened the menu.
 *
 * The page's own CSS (style.css) makes the play surface unselectable with no
 * callout; this cancels `contextmenu` and `selectstart` on the whole document
 * while play is on. The menu's dialog, links and any text field keep theirs.
 */
const KEEP = 'dialog, a[href], input, textarea, select, [contenteditable]';

export function guardPlaySurface(
	doc: Pick<Document, 'addEventListener'>,
	/** Play is on: no menu is open over it. */
	playing: () => boolean
) {
	const events = new AbortController();
	const cancel = (event: Event) => {
		if (!playing()) return;
		const target = event.target as Element | null;
		if (typeof target?.closest === 'function' && target.closest(KEEP)) return;
		event.preventDefault();
	};
	for (const type of ['contextmenu', 'selectstart'])
		doc.addEventListener(type, cancel, { signal: events.signal });
	return { dispose: () => events.abort() };
}
