/**
 * The two mutes (#274, David's verdict B on #105): Music and Sound, each its
 * own switch in the settings menu, each kept in localStorage. "Sound" is every
 * effect: engine, burner, intruder, whoosh, battle ambience, catapult, doors
 * and the shield.
 *
 * The single mute that came before (#105 A) was never stored, so there is no
 * old value to carry over: a fresh visit starts with both on.
 */
export interface MutePrefs {
	music: boolean;
	sound: boolean;
}

export const MUTE_KEY = 'robotech.mute';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** What is stored. A missing, blocked or corrupt store reads as nothing muted. */
export function loadMute(store: Store | null | undefined): MutePrefs {
	let saved: Partial<Record<keyof MutePrefs, unknown>> = {};
	try {
		const raw = store?.getItem(MUTE_KEY);
		const parsed: unknown = raw ? JSON.parse(raw) : {};
		if (parsed && typeof parsed === 'object') saved = parsed as typeof saved;
	} catch {
		// Private mode or a hand-edited value: nothing muted.
	}
	return { music: saved.music === true, sound: saved.sound === true };
}

/** Never throws: a store that refuses (quota, private mode) just forgets. */
export function saveMute(store: Store | null | undefined, prefs: MutePrefs): void {
	try {
		store?.setItem(MUTE_KEY, JSON.stringify(prefs));
	} catch {
		// The mute holds for this visit.
	}
}
