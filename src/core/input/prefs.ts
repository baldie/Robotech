/**
 * The player's control settings (#128): set in the settings menu, kept in
 * localStorage. A link can force either way, `?pitch=invert|normal`,
 * `?wheel=invert|normal` and `?touch=tilt|drag`, so a shared link behaves the
 * same on every machine.
 *
 * What is stored and what the link says are kept apart: a link's override
 * holds for that visit only and never reaches storage (#131 review).
 *
 * Tilt to steer (#182) has no fixed default: it is on for phones and tablets
 * (touch-first devices, `isPhone`) and off elsewhere until the player picks,
 * and then the pick holds. So the store keeps
 * `tilt: null` until the player chooses, and the device default fills it in.
 */
export interface ControlPrefs {
	invertPitch: boolean;
	invertWheel: boolean;
	/** Touch steering by tilting the device rather than dragging. */
	tilt: boolean;
}
export type PrefKey = keyof ControlPrefs;
/** What is stored: `tilt` is null until the player has chosen. */
export type SavedPrefs = Omit<ControlPrefs, 'tilt'> & { tilt: boolean | null };
/** The device's defaults for settings that depend on it. */
export interface PrefDefaults {
	tilt: boolean;
}
/** The settings a link forces, and which way. */
export type PrefOverrides = Partial<ControlPrefs>;

export const PREFS_KEY = 'robotech.controls';

/** The URL parameter behind each setting, and its words for on and off. */
export const PREF_PARAMS: Record<PrefKey, { name: string; on: string; off: string }> = {
	invertPitch: { name: 'pitch', on: 'invert', off: 'normal' },
	invertWheel: { name: 'wheel', on: 'invert', off: 'normal' },
	tilt: { name: 'touch', on: 'tilt', off: 'drag' }
};

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What is stored. A missing, blocked or corrupt store reads as defaults. */
export function loadSaved(store: Store | null | undefined): SavedPrefs {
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
		invertWheel: saved.invertWheel === true,
		tilt: typeof saved.tilt === 'boolean' ? saved.tilt : null
	};
}

/** `invert` (or `tilt`) forces a setting on, `normal` (or `drag`) off; anything else leaves it to the player. */
export function urlOverrides(search: string): PrefOverrides {
	const params = new URLSearchParams(search);
	const overrides: PrefOverrides = {};
	for (const key of Object.keys(PREF_PARAMS) as PrefKey[]) {
		const { name, on, off } = PREF_PARAMS[key];
		const value = params.get(name);
		if (value === on) overrides[key] = true;
		else if (value === off) overrides[key] = false;
	}
	return overrides;
}

/**
 * What the game flies with: the link's word where it has one, else what is
 * stored, else the device's default.
 */
export function effectivePrefs(
	saved: SavedPrefs,
	overrides: PrefOverrides,
	defaults: PrefDefaults
): ControlPrefs {
	return { ...saved, tilt: saved.tilt ?? defaults.tilt, ...overrides };
}

/**
 * The stored settings after the player flips `key`, or null when the link
 * holds that setting. Only `key` changes, flipped from what the player sees,
 * and it becomes an explicit choice; an override never enters the result.
 */
export function togglePref(
	saved: SavedPrefs,
	overrides: PrefOverrides,
	key: PrefKey,
	defaults: PrefDefaults
): SavedPrefs | null {
	if (overrides[key] !== undefined) return null;
	return { ...saved, [key]: !effectivePrefs(saved, {}, defaults)[key] };
}

/** Never throws: a store that refuses (quota, private mode) just forgets. */
export function savePrefs(store: Store | null | undefined, prefs: SavedPrefs): void {
	// No tilt choice yet: leave the key out, so the device keeps deciding.
	const { tilt, ...rest } = prefs;
	try {
		store?.setItem(PREFS_KEY, JSON.stringify(tilt === null ? rest : prefs));
	} catch {
		// Nothing to do: the setting holds for this visit.
	}
}

/** `localStorage`, or null where touching it throws (Safari with storage blocked). */
export function browserStore(): Storage | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}
