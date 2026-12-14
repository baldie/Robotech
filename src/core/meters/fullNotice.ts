/**
 * A supply left lying because its bar is full says so (#868, David: "if the
 * player cannot pick up an item because they're at max, a short message
 * should display"). This is when the word shows; what it says, and the word
 * itself, are the pickup word's (ui/hud/pickupWord, #840).
 *
 * Once on contact: the first step a full supply is in reach (run `full`), its
 * word, and never again while the contact lasts. Walk off and come back and it
 * speaks again, but not inside `cooldownMs` of the last time it spoke for that
 * item, so standing at the edge of reach does not chatter; a contact that
 * starts inside the cooldown stays quiet throughout. One word at a time: a
 * second item touched while a word is up waits `gapMs`, then speaks.
 *
 * Engine-free. The numbers are taste guesses (ui).
 */
import type { Supply, SupplyKind } from './supplies';

export const FULL_NOTICE = {
	/** Not again for the same item within this of its last word (ms). */
	cooldownMs: 4000,
	/** No word within this of the last, for any item (ms): the word's own length. */
	gapMs: 900
};

export type FullNoticeTuning = typeof FULL_NOTICE;

export interface NoticeState {
	/** The supplies in reach and full last step, by id. */
	readonly touching: readonly number[];
	/** Of those, the ones done with for this contact: spoken for, or quiet in the cooldown. */
	readonly heard: readonly number[];
	/** When each item last spoke, while that is inside the cooldown. */
	readonly spoken: readonly { readonly id: number; readonly at: number }[];
	/** When the last word, for any item, was said; null before any. */
	readonly lastAt: number | null;
}

export const quietNotice = (): NoticeState => ({
	touching: [],
	heard: [],
	spoken: [],
	lastAt: null
});

/**
 * One step of the notice: `touching` is what is in reach and full now (run
 * step `full`, none for undefined), `clock` the run's ms. Returns the next
 * state, and the kind to say this step, if any.
 */
export function fullNotice(
	state: NoticeState,
	touching: readonly Supply[] | undefined,
	clock: number,
	t: FullNoticeTuning = FULL_NOTICE
): { state: NoticeState; say: SupplyKind | null } {
	const now = touching ?? [];
	const ids = now.map((s) => s.id);
	const spoken = state.spoken.filter((e) => clock - e.at < t.cooldownMs);
	// A contact that ended is forgotten; one that starts in its item's cooldown is quiet throughout.
	const heard = state.heard.filter((id) => ids.includes(id));
	for (const s of now)
		if (
			!state.touching.includes(s.id) &&
			spoken.some((e) => e.id === s.id) &&
			!heard.includes(s.id)
		)
			heard.push(s.id);
	const free = state.lastAt === null || clock - state.lastAt >= t.gapMs;
	const owed = free ? now.find((s) => !heard.includes(s.id)) : undefined;
	if (!owed) return { state: { touching: ids, heard, spoken, lastAt: state.lastAt }, say: null };
	return {
		state: {
			touching: ids,
			heard: [...heard, owed.id],
			spoken: [...spoken.filter((e) => e.id !== owed.id), { id: owed.id, at: clock }],
			lastAt: clock
		},
		say: owed.kind
	};
}
