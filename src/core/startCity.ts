/**
 * Start in city (#2024): a dev-only switch in the menu, on David's unlocked
 * devices only (#1597, `devDevice.ts`). On, the next run opens in Macross City
 * with its waves, skipping space and the arrival; off (the default), today's
 * start. It brings back what #255's Macross City switch did before #302, for
 * testing the waves on a phone, where editing the link is a chore.
 *
 * It is a dev tool, not an experiment to settle, so it is not a
 * `*.experiment.ts` file. Like an experiment it is one stored flag that reads
 * as link words at boot (`startCitySearch`), so every picker stays as it is,
 * and a `biome=` or `at=` word in the link still wins.
 *
 * The words are `biome=city&at=chase`, not `biome=city` alone: a bare
 * `?biome=city` is a city visit with no arrival rules, and so no waves
 * (`net/rules.ts` CityRulesData.arrival, `run.ts` begin). `?at=chase` (#392) is
 * the arrival's end state: the city, the intruder ahead, the waves to come.
 */

/** The device flag in localStorage: '1' while the switch is on. */
export const START_CITY_KEY = 'robotech.startcity';

/** The link words the switch stands for. */
export const START_CITY_WORDS: Readonly<Record<string, string>> = { biome: 'city', at: 'chase' };

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem' | 'removeItem'>;

/** Whether the dev section shows: only on an unlocked device. */
export function startCityShown(unlocked: boolean): boolean {
	return unlocked;
}

/**
 * What this device boots with: the stored pick when unlocked, off when
 * locked, so a friend never keeps a pick they cannot see. A missing, blocked
 * or odd store reads as off.
 */
export function loadStartCity(store: Reads | null | undefined, unlocked: boolean): boolean {
	if (!unlocked) return false;
	try {
		return store?.getItem(START_CITY_KEY) === '1';
	} catch {
		return false;
	}
}

/** Never throws: a store that refuses just forgets, and the change holds for this visit. */
export function saveStartCity(store: Writes | null | undefined, on: boolean): void {
	try {
		if (on) store?.setItem(START_CITY_KEY, '1');
		else store?.removeItem(START_CITY_KEY);
	} catch {
		// Nothing to do.
	}
}

/** The link's own start word (`?biome=…` or `?at=…`), which wins over the switch; null when none. */
export function startCityLink(search: string): string | null {
	const params = new URLSearchParams(search);
	for (const param of Object.keys(START_CITY_WORDS)) {
		const said = params.get(param);
		if (said !== null) return `?${param}=${said}`;
	}
	return null;
}

/** The query the game boots with: the link, plus the switch's words when on and the link says no start of its own. */
export function startCitySearch(search: string, on: boolean): string {
	if (!on || startCityLink(search) !== null) return search;
	const params = new URLSearchParams(search);
	for (const [param, value] of Object.entries(START_CITY_WORDS)) params.set(param, value);
	return `?${params.toString()}`;
}

/** What the menu's row shows. */
export interface StartCityRow {
	/** aria-checked: the pick in force, the link's when it speaks. */
	checked: boolean;
	/** The link holds the start for this visit: shown, not flippable. */
	locked: boolean;
	/** The next boot would start elsewhere: the reload button shows. */
	pending: boolean;
	about: string;
}

/** `search` is the link as typed; `booted` the pick at load (what is running), `stored` the pick now. */
export function startCityRow(search: string, booted: boolean, stored: boolean): StartCityRow {
	const link = startCityLink(search);
	const words = ['The next run opens in Macross City with its waves, skipping space', '#2024'];
	if (link) words.push(`set by the link (${link})`);
	else if (booted !== stored) words.push(`${stored ? 'on' : 'off'} after reload`);
	return {
		checked: link ? isCityStart(search) : stored,
		locked: link !== null,
		pending: link === null && booted !== stored,
		about: words.join(' · ')
	};
}

/** Whether the link's words open the city: `biome=city`, or the chase (#392) that implies it. */
function isCityStart(search: string): boolean {
	const params = new URLSearchParams(search);
	const said = (param: string) => params.get(param)?.trim().toLowerCase();
	return said('biome') === 'city' || said('at') === START_CITY_WORDS['at'];
}
