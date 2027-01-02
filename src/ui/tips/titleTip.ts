/**
 * The one tip on the title while it loads (#4202; David's A on #4182): a space tip,
 * up from the bundle's first moments and gone once the campaign can be launched. It never
 * changes while it is up, and nothing waits for it. It shares the other loading
 * screens' deck, so the next load, or space's slow card, goes on from there.
 */
import type { TipDeck } from './deck';
import { createTipLine, type TipPage } from './tipLine';

export interface TitleTip {
	/** The campaign can be launched: the tip goes. */
	ready(): void;
	/** The load failed: no tip under the reason why. */
	clear(): void;
}

/** `page.root` is index.html's `.intro-tip`. It leaves no mark for the next page. */
export function showTitleTip(
	page: Omit<TipPage, 'session' | 'single'>,
	search: string,
	deck: TipDeck
): TitleTip {
	const line = createTipLine({ ...page, session: null, single: 'space' }, search, deck);
	line.cover('space', 1);
	return { ready: () => line.cover('space', 0), clear: () => line.clear() };
}
