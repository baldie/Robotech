import { pitchInvert, wheelInvert } from './desktop';

/**
 * The player's control settings (#128): set in the settings menu, kept in
 * localStorage. `?pitch=invert` and `?wheel=invert` still override what is
 * stored, so a shared link behaves the same on every machine.
 */
export interface ControlPrefs {
	invertPitch: boolean;
	invertWheel: boolean;
}

export const PREFS_KEY = 'robotech.controls';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What is stored, then the URL on top. A missing, blocked or corrupt store reads as defaults. */
export function loadPrefs(store: Store | null | undefined, search: string): ControlPrefs {
	let saved: Partial<ControlPrefs> = {};
	try {
		const raw = store?.getItem(PREFS_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : {};
		if (parsed && typeof parsed === 'object') saved = parsed as Partial<ControlPrefs>;
	} catch {
		// Private mode, a sandboxed iframe or a hand-edited value: defaults.
	}
	return {
		invertPitch: pitchInvert(search) || saved.invertPitch === true,
		invertWheel: wheelInvert(search) || saved.invertWheel === true
	};
}

/** Never throws: a store that refuses (quota, private mode) just forgets. */
export function savePrefs(store: Store | null | undefined, prefs: ControlPrefs): void {
	try {
		store?.setItem(PREFS_KEY, JSON.stringify(prefs));
	} catch {
		// Nothing to do: the setting holds for this visit.
	}
}

/** `localStorage`, or null where touching it throws (Safari with storage blocked). */
export function browserStore(): Store | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}
