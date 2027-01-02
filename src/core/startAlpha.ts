import { earthRun, type StartPick } from './startWave';
import { pickAlphaHives } from './earth/alphaHives';
import { startBiomeSearch } from './startBiome';

/**
 * Start with Alpha Fighter (#4509): a dev-only switch in the menu's Dev section, on
 * David's unlocked devices only (#1597, `devDevice.ts`). While it is on, a run on Earth
 * opens, and goes again, with the pilot already in the Alpha: repaired, its tank full,
 * out before its hangar's doorway. It is the same jet a player repairs, at the levels it
 * has then (earth/alphaHangarPose `apron`), so whatever it can do can be tried at once.
 *
 * The stored pick reads as `?startalpha=on` at boot (`startAlphaSearch`), which brings
 * the "Alpha and hives" switch the hangar needs with it, and starts in town whichever of
 * Earth's starts is picked. `startalpha=` in the link still wins, and so does
 * `alphahives=off`.
 */

/** The device flag in localStorage: '1' while the switch is on. */
export const START_ALPHA_KEY = 'robotech.startalpha';
const WORD = 'startalpha';

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem' | 'removeItem'>;

/** What this device boots with: off by default, on a locked one, and on a missing or blocked store. */
export function loadStartAlpha(store: Reads | null | undefined, unlocked: boolean): boolean {
	if (!unlocked) return false;
	try {
		return store?.getItem(START_ALPHA_KEY) === '1';
	} catch {
		return false;
	}
}

/** Never throws: a store that refuses just forgets. */
export function saveStartAlpha(store: Writes | null | undefined, on: boolean): void {
	try {
		if (on) store?.setItem(START_ALPHA_KEY, '1');
		else store?.removeItem(START_ALPHA_KEY);
	} catch {
		// Nothing to do.
	}
}

const said = (search: string, word: string): string | null =>
	new URLSearchParams(search).get(word)?.trim().toLowerCase() ?? null;

/** `?startalpha=on` or `off` (`sim`). The query the game boots with: `search` (Start in's and Start on Wave #'s words already in it), made a start in the Alpha when that is picked and it is a run on Earth. */
export function startAlphaSearch(search: string, on: boolean): string {
	const word = said(search, WORD);
	if (!(word === null ? on : word === 'on')) return search;
	if (!earthRun(search) || said(search, 'alphahives') === 'off') return search;
	const params = new URLSearchParams(search);
	params.set(WORD, 'on');
	params.set('alphahives', 'on');
	// The yard and the opening end in town: the jet is there already.
	params.set('at', 'chase');
	return `?${params.toString()}`;
}

/** `?startalpha=on` (debug; `sim`): whether the run `search` boots, as `startAlphaSearch` left it, starts in the Alpha. */
export const pickStartAlpha = (search: string): boolean =>
	said(search, WORD) === 'on' && pickAlphaHives(search) && earthRun(search);

/** What the menu's Start with Alpha Fighter row shows. */
export interface StartAlphaRow {
	checked: boolean;
	/** The link holds `startalpha=` for this visit: shown, not flippable. */
	locked: boolean;
	/** The next boot would start otherwise: the reload button shows. */
	pending: boolean;
	about: string;
}

/** What of the Dev section decides it. */
export type AlphaPick = Pick<StartPick, 'biome'> & { readonly alpha: boolean };

/** `search` is the link as typed; `booted` the picks at load (what is running), `stored` the picks now. */
export function startAlphaRow(search: string, booted: AlphaPick, stored: AlphaPick): StartAlphaRow {
	const link = said(search, WORD);
	const starts = ({ biome, alpha }: AlphaPick) =>
		pickStartAlpha(startAlphaSearch(startBiomeSearch(search, biome), alpha));
	const pending = starts(booted) !== starts(stored);
	const words = ['A run on Earth starts in the repaired Alpha, fuelled and armed', '#4509'];
	if (link !== null) words.push(`set by the link (?${WORD}=${link})`);
	else if (said(search, 'alphahives') === 'off') words.push('not with ?alphahives=off in the link');
	else if (!earthRun(startBiomeSearch(search, stored.biome)))
		words.push('only when Start in is Earth');
	else if (pending) words.push(`${stored.alpha ? 'On' : 'Off'} after reload`);
	return {
		checked: link === null ? stored.alpha : link === 'on',
		locked: link !== null,
		pending,
		about: words.join(' · ')
	};
}
