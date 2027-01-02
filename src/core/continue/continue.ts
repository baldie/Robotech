/**
 * Continue to next level (#2907; the design is #2734): from the Victory screen
 * in Macross City to the Earth town, the score with you. A straight cut. David:
 * "it just transitions altogether."
 *
 * The page goes by a reload, with a mark left for the next boot, as "Reload to
 * apply" does. The city is the heaviest thing the game loads, and a page has
 * one biome for life; a reload is the one way sure to let go of all of it
 * before Earth goes up, above all on a phone. The biome card covers it: up
 * before the reload, up again from the next page's first paint (index.html),
 * and down as every start's is.
 *
 * The mark is read once. So a run that ends on Earth goes again where any new
 * run starts: a plain reload.
 *
 * What comes along is the score so far (`Carried`), and nothing else: no
 * Protoculture, until David says (#2907).
 */
import type { Biome } from '../city/pick';
import type { Run } from '../run';

/** The score so far (core/score), as the next level's run counts on from it. */
export interface Carried {
	/** Foes brought down. */
	readonly kills: number;
	/** Their hits to kill, summed. */
	readonly worth: number;
	/** How long it took on the sim clock, ms. */
	readonly ms: number;
	/**
	 * True when the city leg started from the normal single-player start with a
	 * clean link (#3750): eligible for the Fastest runs board if Earth is also
	 * finished cleanly.
	 */
	readonly speedrun?: true;
}

const NOTHING: Carried = { kills: 0, worth: 0, ms: 0 };

/** The mark in sessionStorage. index.html's first paint reads it too. */
export const CONTINUE_KEY = 'robotech.continue';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Written and taken off again, to see whether the store keeps anything. */
const PROBE_KEY = 'robotech.probe';

/**
 * Whether a mark can be left at all. Some browsers hand over a store and then
 * refuse every write; the button is on for everyone (#3413), so it has to know
 * before it is pressed.
 */
export function canMark(store: Store | null | undefined): boolean {
	try {
		store?.setItem(PROBE_KEY, '1');
		store?.removeItem(PROBE_KEY);
		return !!store;
	} catch {
		return false;
	}
}

/**
 * The level after this one, or null: then its button is hidden, never shown
 * dead. Earth from Macross City, for every single-player run (#3413; David,
 * 2026-12-27: "Decision: earth should be enabled now"). `from` is the page's
 * biome (a run that flew into the city is still on the space page); `canLeave`
 * is `canMark`'s answer. None in a shared world: co-op on Earth is not
 * discussed yet.
 */
export function nextBiome({
	canLeave,
	from,
	shared
}: {
	readonly canLeave: boolean;
	readonly from: Biome;
	readonly shared: boolean;
}): Biome | null {
	return canLeave && !shared && from !== 'earth' ? 'earth' : null;
}

/** What `run` has to carry on. */
export function carriedOf(run: Run): Carried {
	const { kills = 0, worth = 0, beforeMs = 0 } = run.waves ?? {};
	return { kills, worth, ms: run.clock + beforeMs };
}

const isAmount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

/** A score of the right shape, off the wire or out of the store. */
export function isCarried(x: unknown): x is Carried {
	if (typeof x !== 'object' || x === null) return false;
	const c = x as Record<string, unknown>;
	return (
		Number.isInteger(c['kills']) &&
		['kills', 'worth', 'ms'].every((k) => isAmount(c[k])) &&
		(c['speedrun'] === undefined || c['speedrun'] === true)
	);
}

/** Leaves the mark for the next boot. False, never a throw, where storage is blocked. */
export function markContinue(store: Store | null | undefined, carried: Carried): boolean {
	try {
		store?.setItem(CONTINUE_KEY, JSON.stringify(carried));
		return !!store;
	} catch {
		return false;
	}
}

/**
 * Reads the mark and clears it: null with none. A damaged one still goes to
 * Earth, with no score: the first paint has already put the title away for it.
 */
export function consumeContinue(store: Store | null | undefined): Carried | null {
	let raw: string | null = null;
	try {
		raw = store?.getItem(CONTINUE_KEY) ?? null;
		store?.removeItem(CONTINUE_KEY);
	} catch {
		// Blocked: no mark was left either.
	}
	if (raw === null) return null;
	try {
		const read: unknown = JSON.parse(raw);
		return isCarried(read) ? read : NOTHING;
	} catch {
		return NOTHING;
	}
}

/** Words that stage a start: the link's are for the level it named, not the next. */
const STAGED = /^(wave|startalpha|interior|shot.*)$/;

/** Words stripped when returning from Earth's ending to a fresh title visit (#3411). */
const TITLE_STRIP = /^(biome|at|wave|startalpha|intro|interior|kit|shot.*)$/;

/**
 * The query the next level boots with: Earth's opening (#2913, core/earth/opening),
 * which ends riding into town, hunted.
 */
export function continueSearch(search: string): string {
	const params = new URLSearchParams(search);
	for (const word of [...params.keys()]) if (STAGED.test(word)) params.delete(word);
	params.set('biome', 'earth');
	params.set('at', 'opening');
	return `?${params.toString()}`;
}

/**
 * The URL to return to the title screen as a fresh visit (#3411): strips biome
 * and staging query words so the next run begins on the title with nothing
 * carried over, while keeping non-staging options such as `scores`.
 */
export function titleReturnUrl(pathname: string, search: string): string {
	const params = new URLSearchParams(search);
	for (const word of [...params.keys()]) if (TITLE_STRIP.test(word)) params.delete(word);
	const qs = params.toString();
	return qs ? `${pathname}?${qs}` : pathname;
}

/** Clears any continue or skip-intro mark before returning to the title (#3411). */
export function clearForTitle(store: Store | null | undefined): void {
	try {
		store?.removeItem(CONTINUE_KEY);
		store?.removeItem('robotech.skipIntro');
	} catch {
		// Blocked storage: nothing was kept either.
	}
}
