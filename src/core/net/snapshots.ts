/**
 * Snapshots against the one the client has (#2433; multiplayer spec section
 * 4.5, phase 4b item 3), as Quake 3's are.
 */
import type { WorldEvent } from '../players/events';
import { OWNER } from '../players/world';
import type { Delta } from './delta';
import type { View } from './view';

/** Ticks a snapshot is kept, at both ends, to say a later one against: 2 s. */
export const HISTORY_TICKS = 120;

/** What happened on one tick. */
export interface TickEvents {
	readonly tick: number;
	readonly events: readonly WorldEvent[];
}

/** One snapshot on the wire. */
export type Snapshot = {
	readonly tick: number;
	/** Everything since the snapshot the client last had: it skips what it has heard. */
	readonly events: readonly TickEvents[];
} & (
	| { readonly base: null; readonly view: View }
	/** What changed since the snapshot of tick `base`. */
	| { readonly base: number; readonly delta: Delta }
);

/** The fields of the player's own record: said whole in every snapshot (spec section 4.5). */
export const OWN_FIELDS: ReadonlySet<string> = new Set(
	(Object.keys(OWNER) as (keyof typeof OWNER)[]).filter(
		(k) => OWNER[k] === 'player' || OWNER[k] === 'machine' || OWNER[k] === 'split'
	)
);

/** The room's end, one a seat. */
export interface SnapSender {
	/** What happened on `tick`: it rides on the next snapshot, and on each after it until one is acknowledged. */
	happened(tick: number, events: readonly WorldEvent[]): void;
	/** The snapshot of `tick`, against the last one acknowledged, or whole. */
	send(tick: number, view: View): Snapshot;
	/** The client says it has the snapshot of `tick`; null, that it has none. */
	acked(tick: number | null): void;
}

export function createSnapSender(): SnapSender {
	return {
		happened() {},
		send: (_, view) => ({ tick: -1, events: [], base: null, view }),
		acked() {}
	};
}

/** The client's end. */
export interface SnapReceiver {
	/** The view and the news in it; null for one that says nothing new, or cannot be read. */
	take(snap: Snapshot): { readonly view: View; readonly events: readonly TickEvents[] } | null;
	/** The tick of the last snapshot taken: the client's messages carry it. */
	readonly tick: number | null;
}

export function createSnapReceiver(): SnapReceiver {
	return { take: () => null, tick: null };
}
