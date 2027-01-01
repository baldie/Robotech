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

/**
 * The lobby's own six (#4494), offered there in their place. David's three
 * first ("I'm ready", "Lets go!", "Hang on"); the rest are Tower's guesses.
 * Only chat: "I'm ready" starts nothing.
 */
export const LOBBY_PHRASES = [
	"I'm ready",
	"Let's go!",
	'Hang on',
	'Hi everyone',
	'One more coming',
	'Be right back'
] as const;

/** A phrase's id: its place in `PHRASES`, the lobby's after the game's. */
export type PhraseId = number;

const ALL: readonly string[] = [...PHRASES, ...LOBBY_PHRASES];

/** Where a player is, for the phrases they are offered (#4494). */
export type PhrasePlace = 'game' | 'lobby';

const IDS: Readonly<Record<PhrasePlace, readonly PhraseId[]>> = {
	game: PHRASES.map((_, i) => i),
	lobby: LOBBY_PHRASES.map((_, i) => PHRASES.length + i)
};

/** The ids offered there, in order. */
export function phrasesOf(place: PhrasePlace): readonly PhraseId[] {
	return IDS[place];
}

/** Whether `id` names one of the phrases. */
export function isPhraseId(id: unknown): id is PhraseId {
	return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < ALL.length;
}

/** The words of phrase `id`, or null for anything that is not one. */
export function phraseText(id: unknown): string | null {
	return isPhraseId(id) ? ALL[id]! : null;
}
