import { pickBiome } from './city/pick';
import { OPENING_MOST } from './earth/waveCounts';
import { startBiomeSearch, type StartPlace } from './startBiome';

/**
 * Start on Wave # (#4045): a dev-only number in the menu's Dev section, on
 * David's unlocked devices only (#1597, `devDevice.ts`), under Start in. An
 * Earth run opens straight on that wave, with its own Invid and edge, and goes
 * on from there as any run does.
 *
 * The stored number reads as `?wave=` at boot (`startWaveSearch`), which
 * earth/invidWaves `pickOpening` opens on, so a `wave=` word in the link still
 * wins. Only a start on Earth that has waves gets it: the city reads the same
 * word. Wave 1 is where every run starts, so 1 is no pick at all.
 */

/** The device flag in localStorage: the wave, while one past the first is picked. */
export const START_WAVE_KEY = 'robotech.startwave';
export const FIRST_WAVE = 1;

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem' | 'removeItem'>;

/** The wave typed: a positive whole number up to `OPENING_MOST`, an empty field the first; null for anything else. */
export function readStartWave(typed: string): number | null {
	const text = typed.trim();
	if (text === '') return FIRST_WAVE;
	if (!/^\d+$/.test(text)) return null;
	const wave = Number(text);
	return wave >= FIRST_WAVE && wave <= OPENING_MOST ? wave : null;
}

/** What this device boots with: the first wave when locked, so a friend never keeps a pick they cannot see, or on a missing, blocked or odd store. */
export function loadStartWave(store: Reads | null | undefined, unlocked: boolean): number {
	if (!unlocked) return FIRST_WAVE;
	try {
		return readStartWave(store?.getItem(START_WAVE_KEY) ?? '') ?? FIRST_WAVE;
	} catch {
		return FIRST_WAVE;
	}
}

/** Never throws: a store that refuses just forgets. */
export function saveStartWave(store: Writes | null | undefined, wave: number): void {
	try {
		if (wave === FIRST_WAVE) store?.removeItem(START_WAVE_KEY);
		else store?.setItem(START_WAVE_KEY, String(wave));
	} catch {
		// Nothing to do.
	}
}

/** Whether `search` starts a run on Earth that has waves: earth/invidWaves `wavesOnEarth`, without its code in the boot chunk. */
export function earthRun(search: string): boolean {
	const at = new URLSearchParams(search).get('at')?.trim().toLowerCase() ?? '';
	return pickBiome(search) === 'earth' && ['chase', 'yard', 'opening'].includes(at);
}

const linkWave = (search: string) => new URLSearchParams(search).get('wave');

/** The query the game boots with: `search` (Start in's words already in it), plus `wave=` when one is picked, on Earth, and the link has none. */
export function startWaveSearch(search: string, wave: number): string {
	if (wave === FIRST_WAVE || linkWave(search) !== null || !earthRun(search)) return search;
	const params = new URLSearchParams(search);
	params.set('wave', String(wave));
	return `?${params.toString()}`;
}

/** What the menu's Start on Wave # row shows. */
export interface StartWaveRow {
	/** What the field holds: the pick, or the link's own word. */
	value: string;
	/** The link holds `wave=` for this visit: shown, not editable. */
	locked: boolean;
	/** The next boot would open on another wave: the reload button shows. */
	pending: boolean;
	about: string;
}

/** What is picked in the Dev section: where a run starts, and on which wave. */
export interface StartPick {
	readonly biome: StartPlace;
	readonly wave: number;
}

/** `search` is the link as typed; `booted` the picks at load (what is running), `stored` the picks now. */
export function startWaveRow(search: string, booted: StartPick, stored: StartPick): StartWaveRow {
	const link = linkWave(search);
	const words = ['Which wave a run on Earth opens on', '#4045'];
	const opens = ({ biome, wave }: StartPick) =>
		earthRun(startBiomeSearch(search, biome)) ? wave : FIRST_WAVE;
	const pending = link === null && opens(booted) !== opens(stored);
	if (link !== null) words.push(`set by the link (?wave=${link})`);
	else if (!earthRun(startBiomeSearch(search, stored.biome)))
		words.push('only when Start in is Earth');
	else if (pending) words.push(`Wave ${stored.wave} after reload`);
	return {
		value: link ?? String(stored.wave),
		locked: link !== null,
		pending,
		about: words.join(' · ')
	};
}

/** Said under the field while what is in it is no wave. */
export const NO_SUCH_WAVE = `Type a whole number from ${FIRST_WAVE} to ${OPENING_MOST}`;
