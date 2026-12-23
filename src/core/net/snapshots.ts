/**
 * Snapshots against the one the client has (#2433; multiplayer spec section
 * 4.5, phase 4b item 3), as Quake 3's are. The client's messages carry the tick
 * of the last snapshot it took; the room says each new one as what changed
 * since that one. Nothing leans on the pipe: a snapshot that is lost, late,
 * doubled or overtaken costs nothing but itself, for the next to arrive stands
 * on one the client is known to have.
 *
 * A snapshot is whole when there is nothing to stand on: on joining, on coming
 * back (a new sender and receiver), and when the client's word is too old.
 */
import type { WorldEvent } from '../players/events';
import { OWNER } from '../players/world';
import { apply, delta, type Delta } from './delta';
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
	/** What happened since the last snapshot, or on a lossy pipe since the one the client last had: it skips what it has heard. */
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
	/** What happened on `tick`: it rides on the next snapshot (`SnapSenderOptions.lossy`: and on each after it, until one is acknowledged). */
	happened(tick: number, events: readonly WorldEvent[]): void;
	/** The snapshot of `tick`, against the last one acknowledged, or whole. */
	send(tick: number, view: View): Snapshot;
	/** The client says it has the snapshot of `tick`; null, that it has none. */
	acked(tick: number | null): void;
}

export interface SnapSenderOptions {
	/**
	 * The pipe may lose a snapshot, or let one overtake another: what happened is
	 * said again until it is acknowledged. A WebSocket does neither, and there a
	 * repeat is bytes for nothing (spec section 4.3), several times over: at eight
	 * players what happens costs more than the views do.
	 */
	readonly lossy?: boolean;
}

export function createSnapSender({ lossy = false }: SnapSenderOptions = {}): SnapSender {
	/** The views sent, by tick, oldest first: records the world shares, not copies. */
	const sent = new Map<number, View>();
	let has: number | null = null;
	let news: TickEvents[] = [];
	return {
		happened(tick, events) {
			if (events.length) news = [...news, { tick, events }];
		},
		send(tick, view) {
			forget(sent, tick - HISTORY_TICKS);
			const from = has === null ? undefined : sent.get(has);
			sent.set(tick, view);
			const said = { tick, events: news };
			if (!lossy) news = [];
			return has === null || !from
				? { ...said, base: null, view }
				: { ...said, base: has, delta: delta(from, view, OWN_FIELDS) };
		},
		acked(tick) {
			if (tick === null || !sent.has(tick) || (has !== null && tick <= has)) return;
			has = tick;
			news = news.filter((n) => n.tick > tick);
			forget(sent, tick);
		}
	};
}

/** Drops the views from before `tick`. */
function forget(views: Map<number, View>, tick: number) {
	for (const t of views.keys()) if (t < tick) views.delete(t);
}

/** The client's end. */
export interface SnapReceiver {
	/** The view and the news in it; null for one that says nothing new, or cannot be read. */
	take(snap: Snapshot): { readonly view: View; readonly events: readonly TickEvents[] } | null;
	/** The tick of the last snapshot taken: the client's messages carry it. */
	readonly tick: number | null;
}

export function createSnapReceiver(): SnapReceiver {
	/** The views taken that the room may still say one against. */
	const had = new Map<number, View>();
	let newest: number | null = null;
	return {
		take(snap) {
			const { tick, base } = snap;
			if (newest !== null && tick <= newest) return null;
			const from = base === null ? undefined : had.get(base);
			if (base !== null && !from) return null;
			const view = base === null ? snap.view : apply(snap.delta, from!);
			// The room never goes back to one older than it has just used, nor than it keeps.
			forget(had, base ?? tick - HISTORY_TICKS);
			had.set(tick, view);
			const events = snap.events.filter((e) => newest === null || e.tick > newest);
			newest = tick;
			return { view, events };
		},
		get tick() {
			return newest;
		}
	};
}
