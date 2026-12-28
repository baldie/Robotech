import { pickBiome, type Biome } from './city/pick';

/**
 * Start in (#2160, replacing #2024's Start in city switch): a dev-only biome
 * picker in the menu, on David's unlocked devices only (#1597, `devDevice.ts`).
 * Built from one table (`START_BIOMES`), so a new biome adds one row and
 * appears in the menu with no other menu change.
 *
 * Like #2024, it is a dev tool rather than an experiment to settle. The stored
 * pick reads as link words at boot (`startBiomeSearch`), so every picker stays
 * as it is, and a `biome=` or `at=` word in the link still wins.
 *
 * Macross City uses `biome=city&at=chase`, not `biome=city` alone: a bare
 * `?biome=city` is a city visit with no arrival rules, and so no waves
 * (`net/rules.ts` CityRulesData.arrival, `run.ts` begin). `?at=chase` (#392) is
 * the arrival's end state: the city, the intruder ahead, the waves to come.
 */

/** The device flag in localStorage: a `Biome` id while a non-default biome is picked. */
export const START_BIOME_KEY = 'robotech.startbiome';

/** Legacy flag from #2024 (`'1'` meant Macross City); migrated on read and cleared on save. */
export const LEGACY_START_CITY_KEY = 'robotech.startcity';

/** A row of the picker: a biome, or somewhere else in one that a run may start. */
export type StartPlace = Biome | 'yard' | 'opening';

export interface StartBiomeOption {
	/** Stored value in localStorage and identifier for this choice. */
	readonly id: StartPlace;
	/** Label shown in the menu's Start in row. */
	readonly label: string;
	/** Link words applied at boot when this option is picked (empty for the default). */
	readonly words: Readonly<Record<string, string>>;
}

/**
 * One table of start biomes: adding a row here adds the biome to the menu with
 * no other menu change. Index 0 is the default.
 */
export const START_BIOMES: readonly StartBiomeOption[] = [
	{
		id: 'space',
		label: 'Space (arrival)',
		words: {}
	},
	{
		id: 'city',
		label: 'City Section 2',
		words: { biome: 'city', at: 'chase' }
	},
	{
		id: 'earth',
		label: 'Earth',
		// Riding in, hunted (#2906): `?biome=earth` alone is a visit, with no waves, as the city's is.
		words: { biome: 'earth', at: 'chase' }
	},
	{
		// Beyond the mesa on the way into town (#2905).
		id: 'yard',
		label: 'Earth (yard)',
		words: { biome: 'earth', at: 'yard' }
	},
	{
		// ...and the opening there (#2913): where Continue to next level goes too.
		id: 'opening',
		label: 'Earth (opening)',
		words: { biome: 'earth', at: 'opening' }
	}
];

export const DEFAULT_START_BIOME: StartPlace = START_BIOMES[0]!.id;

const LINK_PARAMS: readonly string[] = ['biome', 'at'];

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem' | 'removeItem'>;

function findStartBiome(id: string | null | undefined): StartBiomeOption {
	return START_BIOMES.find((b) => b.id === id) ?? START_BIOMES[0]!;
}

/** Whether the dev section shows: only on an unlocked device. */
export function startBiomeShown(unlocked: boolean): boolean {
	return unlocked;
}

/**
 * What this device boots with: the stored pick when unlocked, the default when
 * locked so a friend never keeps a pick they cannot see. Migrates #2024's
 * `robotech.startcity = '1'` to `'city'`. A missing, blocked, or unknown store
 * value reads as the default.
 */
export function loadStartBiome(store: Reads | null | undefined, unlocked: boolean): StartPlace {
	if (!unlocked) return DEFAULT_START_BIOME;
	try {
		const raw = store?.getItem(START_BIOME_KEY);
		if (raw !== null && raw !== undefined) {
			return findStartBiome(raw).id;
		}
		if (store?.getItem(LEGACY_START_CITY_KEY) === '1') {
			return 'city';
		}
		return DEFAULT_START_BIOME;
	} catch {
		return DEFAULT_START_BIOME;
	}
}

/** Never throws: a store that refuses just forgets, and the change holds for this visit. */
export function saveStartBiome(store: Writes | null | undefined, biome: StartPlace): void {
	try {
		store?.removeItem(LEGACY_START_CITY_KEY);
		if (biome === DEFAULT_START_BIOME) store?.removeItem(START_BIOME_KEY);
		else store?.setItem(START_BIOME_KEY, biome);
	} catch {
		// Nothing to do.
	}
}

/** Advance to the next biome in `START_BIOMES`, wrapping around. */
export function stepStartBiome(current: StartPlace): StartPlace {
	const index = START_BIOMES.findIndex((b) => b.id === current);
	const next = index < 0 ? 0 : (index + 1) % START_BIOMES.length;
	return START_BIOMES[next]!.id;
}

/** The link's own start word (`?biome=…` or `?at=…`), which wins over the picker; null when none. */
export function startBiomeLink(search: string): string | null {
	const params = new URLSearchParams(search);
	for (const param of LINK_PARAMS) {
		const said = params.get(param);
		if (said !== null) return `?${param}=${said}`;
	}
	return null;
}

/** The query the game boots with: the link, plus the chosen biome's words when the link says no start of its own. */
export function startBiomeSearch(search: string, biome: StartPlace): string {
	const option = findStartBiome(biome);
	const entries = Object.entries(option.words);
	if (entries.length === 0 || startBiomeLink(search) !== null) return search;
	const params = new URLSearchParams(search);
	for (const [param, value] of entries) params.set(param, value);
	return `?${params.toString()}`;
}

/** The row a link's own words start in. */
function linked(search: string): StartBiomeOption {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase();
	const biome = pickBiome(search);
	return findStartBiome(biome === 'earth' && (at === 'yard' || at === 'opening') ? at : biome);
}

/** What the menu's Start in row shows. */
export interface StartBiomeRow {
	/** The option label shown in the button's <b> lamp. */
	label: string;
	/** The link holds the start for this visit: shown, not flippable. */
	locked: boolean;
	/** The next boot would start elsewhere: the reload button shows. */
	pending: boolean;
	about: string;
}

/** `search` is the link as typed; `booted` the pick at load (what is running), `stored` the pick now. */
export function startBiomeRow(
	search: string,
	booted: StartPlace,
	stored: StartPlace
): StartBiomeRow {
	const link = startBiomeLink(search);
	const option = link ? linked(search) : findStartBiome(stored);
	const words = ['Which biome the next run opens in', '#2160'];
	if (link) words.push(`set by the link (${link})`);
	else if (booted !== stored) words.push(`${option.label} after reload`);
	return {
		label: option.label,
		locked: link !== null,
		pending: link === null && booted !== stored,
		about: words.join(' · ')
	};
}
