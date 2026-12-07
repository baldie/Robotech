/**
 * The player's control settings (#128): set in the settings menu, kept in
 * localStorage. A link can force either way, `?pitch=invert|normal` and
 * `?wheel=invert|normal`, so a shared link behaves the same on every machine.
 *
 * What is stored and what the link says are kept apart: a link's override
 * holds for that visit only and never reaches storage (#131 review).
 */
export interface ControlPrefs {
	invertPitch: boolean;
	invertWheel: boolean;
}
export type PrefKey = keyof ControlPrefs;
/** The settings a link forces, and which way. */
export type PrefOverrides = Partial<ControlPrefs>;

export const PREFS_KEY = 'robotech.controls';

/** The URL parameter behind each setting. */
export const PREF_PARAMS: Record<PrefKey, string> = { invertPitch: 'pitch', invertWheel: 'wheel' };

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What is stored. A missing, blocked or corrupt store reads as defaults. */
export function loadSaved(store: Store | null | undefined): ControlPrefs {
	let saved: Partial<Record<PrefKey, unknown>> = {};
	try {
		const raw = store?.getItem(PREFS_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : {};
		if (parsed && typeof parsed === 'object') saved = parsed as typeof saved;
	} catch {
		// Private mode, a sandboxed iframe or a hand-edited value: defaults.
	}
	return {
		invertPitch: saved.invertPitch === true,
		invertWheel: saved.invertWheel === true
	};
}

/** `invert` forces a setting on, `normal` off; anything else leaves it to the player. */
export function urlOverrides(search: string): PrefOverrides {
	const params = new URLSearchParams(search);
	const overrides: PrefOverrides = {};
	for (const key of Object.keys(PREF_PARAMS) as PrefKey[]) {
		const value = params.get(PREF_PARAMS[key]);
		if (value === 'invert') overrides[key] = true;
		else if (value === 'normal') overrides[key] = false;
	}
	return overrides;
}

/** What the game flies with: the link's word where it has one, else what is stored. */
export function effectivePrefs(saved: ControlPrefs, overrides: PrefOverrides): ControlPrefs {
	return { ...saved, ...overrides };
}

/**
 * The stored settings after the player flips `key`, or null when the link
 * holds that setting. Only `key` changes; an override never enters the result.
 */
export function togglePref(
	saved: ControlPrefs,
	overrides: PrefOverrides,
	key: PrefKey
): ControlPrefs | null {
	if (overrides[key] !== undefined) return null;
	return { ...saved, [key]: !saved[key] };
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
