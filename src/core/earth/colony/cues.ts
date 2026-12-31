/**
 * When what an Invid has on its mind shows a change (#4064), for whoever listens: worked out
 * from ./expression of its own record before and after a step, so nothing is ever said that its
 * body does not show. It changes nothing and is kept nowhere, so a run gone on with from a
 * snapshot says only what is new from there; and nothing in core reads it back.
 *
 * None while the game's own paths have it (after somebody, its claw up, under orders...): those
 * tell of themselves (../invidActs, `RunStep.scouts`).
 */
import type { Vec3 } from '../../math';
import type { Scout } from '../scout';
import { expressionOf, type Mood } from './expression';

/**
 * `startle`: something strong, just now. `curious`: it looks, or goes to see. `wary`: it draws
 * off. `lost`: what it was after is gone. `settle`: it is through, and back to what it was at.
 */
export const CUES = ['startle', 'curious', 'wary', 'lost', 'settle'] as const;
export type InvidCueKind = (typeof CUES)[number];

export interface InvidCue {
	readonly id: number;
	readonly kind: NonNullable<Scout['kind']> | 'scout';
	readonly what: InvidCueKind;
	/** Where it is itself, never where the thing is. */
	readonly at: Vec3;
	/** How new the thing is or was to it, 0 to 1 (./attention): less for one it has met before. */
	readonly novel: number;
}

const SAYS: Readonly<Record<Mood, InvidCueKind | null>> = {
	quiet: null,
	uncertain: 'curious',
	inspecting: 'curious',
	torn: 'curious',
	startled: 'startle',
	wary: 'wary',
	lost: 'lost'
};

/** What changed in `now` since `was`, a step before, at the ledger's tick `tick`. */
function cueOf(was: Scout, now: Scout, tick: number): InvidCueKind | null {
	const [had, has] = [expressionOf(was, tick - 1), expressionOf(now, tick)];
	if (!has) return null;
	const [from, to] = [had && SAYS[had.mood], SAYS[has.mood]];
	if (to) return to === from ? null : to;
	// Back from being at a loss, or from what the game had it at, it says nothing.
	return from && from !== 'lost' ? 'settle' : null;
}

export function cuesOf(was: readonly Scout[], now: readonly Scout[], tick: number): InvidCue[] {
	return now.flatMap((s, k): InvidCue[] => {
		const before = was[k]?.id === s.id ? was[k] : was.find((o) => o.id === s.id);
		if (!before || (!before.attention && !s.attention)) return [];
		const what = cueOf(before, s, tick);
		if (!what) return [];
		const novel = (s.attention?.focus ?? before.attention?.focus)?.novel ?? 0;
		return [{ id: s.id, kind: s.kind ?? 'scout', what, at: s.position, novel }];
	});
}
