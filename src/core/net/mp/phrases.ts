/**
 * Quick phrases (multiplayer phase 3, slice 2, #2240; spec section 7.3): six
 * ready lines a player sends with one tap on a phone, or a number key on an
 * empty chat field. They go up as ids, so they need no filter, and the room
 * passes each on as its words, exactly like a typed line (and under the same
 * rate). The spec's six, in its order: one constant, not a card (spec §12).
 */
export const PHRASES = [
	'Follow me',
	'Need help',
	'On my way',
	'Watch out',
	'Nice shot',
	'Thanks'
] as const;

/** The lobby's own six (#4494). */
export const LOBBY_PHRASES: readonly string[] = [];

/** Where a player is, for the phrases they are offered (#4494). */
export type PhrasePlace = 'game' | 'lobby';

/** The ids offered there, in order. */
export function phrasesOf(_place: PhrasePlace): readonly PhraseId[] {
	return [];
}

/** A phrase's id: its place in `PHRASES`. */
export type PhraseId = number;

/** Whether `id` names one of the phrases. */
export function isPhraseId(id: unknown): id is PhraseId {
	return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < PHRASES.length;
}

/** The words of phrase `id`, or null for anything that is not one. */
export function phraseText(id: unknown): string | null {
	return isPhraseId(id) ? PHRASES[id]! : null;
}
