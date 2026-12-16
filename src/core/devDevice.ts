/**
 * David's devices (#1597): Restart pass and the Experimental menu show only on
 * a device he has unlocked once, by opening the game with `?dev=<his phrase>`.
 * The phrase is checked against its SHA-256 fingerprint and never kept: the
 * link drops `dev=` at boot either way, and the device remembers a flag.
 *
 * This hides debug options from friends; it is not security. The fingerprint
 * is public, and a short phrase can be guessed from it.
 */

/** The device flag in localStorage: '1' on an unlocked device. */
export const DEV_KEY = 'robotech.dev';
/** The link word that carries the phrase. */
export const DEV_PARAM = 'dev';
/** SHA-256 of David's phrase, as hex. The phrase itself is never in the repo. */
export const DEV_FINGERPRINT = '1bfe269c61f023e01fac0c9f4621d95578ed28b680f06542405ef1e23ba882d4';

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem'>;
type Removes = Pick<Storage, 'removeItem'>;

/** Whether this device is unlocked. A missing, blocked or odd store reads as locked. */
export function isUnlocked(store: Reads | null | undefined): boolean {
	try {
		return store?.getItem(DEV_KEY) === '1';
	} catch {
		return false;
	}
}

/** "Lock this device": clears the flag. Never throws. */
export function lockDevice(store: Removes | null | undefined): void {
	try {
		store?.removeItem(DEV_KEY);
	} catch {
		// A store that refuses: nothing to clear.
	}
}

/**
 * The phrase in the link (null when there is no `dev=`) and the link without
 * it, for `history.replaceState`: every other word stays.
 */
export function readDevLink(search: string): { phrase: string | null; search: string } {
	const params = new URLSearchParams(search);
	const phrase = params.get(DEV_PARAM);
	if (phrase === null) return { phrase: null, search };
	params.delete(DEV_PARAM);
	const rest = params.toString();
	return { phrase, search: rest ? `?${rest}` : '' };
}

/** SHA-256 of `text` as lowercase hex; null without Web Crypto (an insecure http origin). */
export async function sha256Hex(
	text: string,
	subtle: SubtleCrypto | null = globalThis.crypto?.subtle ?? null
): Promise<string | null> {
	if (!subtle) return null;
	const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Checks the link's phrase and, on a match, stores the flag. True only when
 * this call newly unlocked the device; a wrong phrase does nothing.
 */
export async function unlockFromLink(
	phrase: string,
	store: (Reads & Writes) | null | undefined,
	fingerprint: string = DEV_FINGERPRINT,
	subtle: SubtleCrypto | null = globalThis.crypto?.subtle ?? null
): Promise<boolean> {
	if (!phrase) return false;
	let print: string | null;
	try {
		print = await sha256Hex(phrase, subtle);
	} catch {
		return false;
	}
	if (print !== fingerprint || isUnlocked(store)) return false;
	try {
		store?.setItem(DEV_KEY, '1');
	} catch {
		return false;
	}
	return isUnlocked(store);
}

/** Whether the Options menu shows its Experimental section. */
export function experimentsShown(unlocked: boolean, experiments: number): boolean {
	return unlocked && experiments > 0;
}

/**
 * Whether the Restart pass button shows. Never in a shared world (David,
 * 2026-12-15), unlocked or not: multiplayer phases inherit this by passing
 * `multiplayer`. On a locked device it shows only while the run's ending
 * prompt says to tap it, so a friend on a phone can still fly again.
 */
export function restartShown(state: {
	unlocked: boolean;
	multiplayer: boolean;
	replayDue: boolean;
}): boolean {
	if (state.multiplayer) return false;
	return state.unlocked || state.replayDue;
}
