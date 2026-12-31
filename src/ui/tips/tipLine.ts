/**
 * The tip under "Loading…" (#4108): on the page's own black, one short line at a
 * time, while a place loads. It covers nothing and holds nothing up: it goes with
 * the black, wherever it had got to. View only.
 *
 * It keeps its own beat, not the game's frame: most of a boot has no frames. A
 * beat counts no more than `BEAT_MOST_MS`, so the freeze while a city is built
 * never skips a tip.
 *
 * It is a line of its own, not part of the card: the place's name and "Loading…"
 * stay where they are as it changes, one tip stays up from the first loading line
 * to the card's fade, and a screen reader hears each once and never the card again.
 */
import type { Biome } from '../../core/city/pick';
import { createTipDeck, type TipDeck } from './deck';
import { TIPS, type Tip } from './tips';

/** How long each stays, and how long one must have been up to count as read. */
export const TIP_MS = 7000;
export const READ_MS = 4000;
/** The stepped fade out, and in again (ui/theme.css has its steps). */
export const SWAP_MS = 200;
const BEAT_MS = 100;
const BEAT_MOST_MS = 500;

/**
 * The words on the screen, for this tab: the page Continue to next level loads
 * puts them up again in its first paint (index.html), so the tip stays put.
 */
export const TIP_KEY = 'robotech.tip';

export interface TipLine {
	/**
	 * How black the screen over `place` is, 1 to 0. All black, its tips are up and
	 * change; fading, the one that is up goes with it; at 0 the place has loaded.
	 */
	cover(place: Biome, black: number): void;
	/** The load failed: no tip under the reason why. */
	clear(): void;
}

/** `?tips=off`: the kill switch, `view`. `?tips=<id>` holds one still, for a screenshot. */
export function pickTips(search: string, tips: readonly Tip[] = TIPS): 'off' | 'on' | Tip {
	const word = new URLSearchParams(search).get('tips')?.trim().toLowerCase();
	if (word === 'off' || word === '0' || word === 'false') return 'off';
	return tips.find((t) => t.id.toLowerCase() === word) ?? 'on';
}

export interface TipPage {
	/** `#tip`, whose one child holds the words. */
	readonly root: HTMLElement;
	/** What outlives the visit, and what only this tab keeps. */
	readonly local: Pick<Storage, 'getItem' | 'setItem'> | null;
	readonly session: Pick<Storage, 'setItem' | 'removeItem'> | null;
	/** Motion turned down: the tips swap, at the same pace. */
	readonly still: () => boolean;
	/** The tab is in the background: nobody is reading. */
	readonly away: () => boolean;
	readonly now: () => number;
	/** One tip a load, of this place only, that never changes: the title's (#4202). */
	readonly single?: Biome;
}

export function createTipLine(
	page: TipPage,
	search: string,
	deck: TipDeck = createTipDeck(page.local)
): TipLine {
	const { single } = page;
	const picked = pickTips(search, single ? TIPS.filter((t) => t.place === single) : TIPS);
	const line = page.root.firstElementChild as HTMLElement;
	const held = typeof picked === 'object' ? picked : null;
	/** Put up by the first paint, from the page before. */
	const left = line.textContent;
	let up: { place: Biome; tip: Tip; ms: number } | null = null;
	let beat: ReturnType<typeof setInterval> | null = null;
	let swap: ReturnType<typeof setTimeout> | null = null;
	let last = 0;
	let black = -1;

	const mark = (words: string | null) => {
		try {
			if (words === null) page.session?.removeItem(TIP_KEY);
			else page.session?.setItem(TIP_KEY, words);
		} catch {
			// The next page starts on a tip of its own.
		}
	};
	const say = (words: string) => {
		if (line.textContent !== words) line.textContent = words;
	};
	const settle = () => {
		if (swap !== null) clearTimeout(swap);
		swap = null;
		line.classList.toggle('swap', false);
	};
	const rest = () => {
		if (beat !== null) clearInterval(beat);
		beat = null;
	};
	const put = (tip: Tip, place: Biome) => {
		const changes = !!up && !page.still();
		up = { place, tip, ms: 0 };
		mark(tip.words);
		settle();
		if (!changes) return say(tip.words);
		line.classList.toggle('swap', true);
		swap = setTimeout(() => {
			say(tip.words);
			settle();
		}, SWAP_MS);
	};
	const tick = () => {
		const now = page.now();
		const by = Math.min(BEAT_MOST_MS, Math.max(0, now - last));
		last = now;
		if (!up || page.away()) return;
		const was = up.ms;
		up.ms += by;
		if (held) return;
		if (was < READ_MS && up.ms >= READ_MS) deck.read(up.tip);
		if (single || up.ms < TIP_MS) return;
		const next = deck.next(up.place, up.tip);
		if (next && next !== up.tip) put(next, up.place);
		else up.ms = 0;
	};
	const clear = () => {
		rest();
		settle();
		say('');
		mark(null);
		up = null;
		black = 0;
	};
	if (picked === 'off') clear();

	return {
		cover(place, now) {
			if (picked === 'off' || (now <= 0 && !up)) return;
			if (now <= 0) {
				deck.loaded(up!.place);
				return clear();
			}
			if (now !== black) page.root.style.opacity = String((black = now));
			if (now < 1) {
				// On its way out: the one that is up goes with the black.
				rest();
				return;
			}
			if (up?.place !== place) {
				const kept = TIPS.find((t) => !up && t.place === place && t.words === left);
				const tip = held ?? kept ?? deck.next(place);
				if (!tip) return;
				put(tip, place);
			}
			if (beat === null) {
				last = page.now();
				beat = setInterval(tick, BEAT_MS);
			}
		},
		clear
	};
}
