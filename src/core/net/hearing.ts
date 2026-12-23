/**
 * What a page that does not wait hears of its steps (#2432, #2434): its own
 * player's doing from the prediction, at once; the world's, the foes' and what
 * they do to the player when the server tells it. The server tells the player's
 * own doing too: each such event is matched with the one already heard, by its
 * kind and its tick, so nothing is heard twice and nothing is lost.
 *
 * Ticks are the page's own records'.
 */
import type { ToldEvent, WorldEvent } from '../players/events';
import type { PlayerId } from '../players/id';

/** The server may put a player's doing this many ticks from where the prediction had it, and it is still the same. */
const SAME_TICKS = 6;

/** Something of the player's own, heard from one side and awaited from the other. */
interface Awaited {
	readonly kind: string;
	readonly tick: number;
}

const ownOnly = (e: WorldEvent, me: PlayerId): e is ToldEvent =>
	!!e.who && 'player' in e.who && e.who.player === me;

/** Takes the one of `kind` nearest `tick` out of `from`, if there is one near enough. */
function claim(from: Awaited[], kind: string, tick: number): boolean {
	let best = -1;
	for (let i = 0; i < from.length; i++) {
		const e = from[i]!;
		const away = Math.abs(e.tick - tick);
		if (e.kind !== kind || away > SAME_TICKS) continue;
		if (best < 0 || away < Math.abs(from[best]!.tick - tick)) best = i;
	}
	if (best < 0) return false;
	from.splice(best, 1);
	return true;
}

export interface Hearing {
	/**
	 * What the server says happened on `tick`. `fresh` is this very step's own,
	 * not yet given to the page: said on both sides, the server's word is taken
	 * and theirs is dropped from it.
	 */
	told(tick: number, events: readonly WorldEvent[], fresh?: ToldEvent[]): void;
	/** What the prediction did on `tick`: those the server has not told already. */
	stepped(tick: number, events: readonly ToldEvent[]): ToldEvent[];
	/** `fresh` goes to the page: the server's word of it is still to come. */
	given(tick: number, fresh: readonly ToldEvent[]): void;
	/** Everything told and not yet given to the page. */
	take(): WorldEvent[];
	/** Forgets what was told and never given: a page that stepped nothing meanwhile has missed it. */
	missed(): void;
	/** A new run: nothing of the last one is awaited. */
	clear(): void;
}

export function createHearing(me: PlayerId): Hearing {
	let news: WorldEvent[] = [];
	/** The player's own, heard here first; and heard from the server first. */
	let predictions: Awaited[] = [];
	let surprises: Awaited[] = [];
	return {
		told(tick, events, fresh = []) {
			for (const e of events) {
				if (!ownOnly(e, me)) {
					news.push(e);
					continue;
				}
				const now = fresh.findIndex((f) => f.kind === e.kind);
				if (now >= 0) {
					fresh.splice(now, 1);
					news.push(e);
				} else if (!claim(predictions, e.kind, tick)) {
					surprises.push({ kind: e.kind, tick });
					news.push(e);
				}
			}
			// The server has been past these: they were never to be.
			predictions = predictions.filter((p) => p.tick >= tick - SAME_TICKS);
		},
		stepped(tick, events) {
			surprises = surprises.filter((s) => s.tick >= tick - SAME_TICKS);
			return events.filter((e) => !claim(surprises, e.kind, tick));
		},
		given(tick, fresh) {
			for (const e of fresh) predictions.push({ kind: e.kind, tick });
		},
		take() {
			const out = news;
			news = [];
			return out;
		},
		missed() {
			news = [];
		},
		clear() {
			news = [];
			predictions = [];
			surprises = [];
		}
	};
}
