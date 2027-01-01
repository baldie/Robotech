/**
 * The one tip under the title's loading bar (#4202; David's A on #4182): a space
 * tip, up from the bundle's first moments and gone with the launch prompt. It never
 * changes while it is up, and nothing waits for it. It shares the other loading
 * screens' deck, so the next load, or space's slow card, goes on from there.
 */
import type { TipDeck } from './deck';
import { createTipLine, type TipPage } from './tipLine';

export interface TitleTip {
	/** The launch prompt is up: the tip goes. */
	ready(): void;
	/** The load failed: no tip under the reason why. */
	clear(): void;
}

/**
 * `page.root` is index.html's `.intro-tip`; `#intro` is `tipped` while it is up, for
 * short screens (ui/intro.css). It leaves no mark for the next page.
 */
export function showTitleTip(
	page: Omit<TipPage, 'session' | 'single'>,
	search: string,
	deck: TipDeck
): TitleTip {
	const line = createTipLine({ ...page, session: null, single: 'space' }, search, deck);
	line.cover('space', 1);
	const title = page.root.parentElement!;
	title.classList.toggle('tipped', !!page.root.firstElementChild!.textContent);
	const gone = (how: () => void) => () => {
		how();
		title.classList.toggle('tipped', false);
	};
	return { ready: gone(() => line.cover('space', 0)), clear: gone(() => line.clear()) };
}
