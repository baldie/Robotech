/** Watching a teammate while missing in action (#3032). Stub: the tests come first. */
import type { BoomCast, ChaseView } from '../../camera/chase';
import type { View } from '../view';
import type { RemotePlayer } from './client';
import type { RosterEntry, SeatId } from './messages';

export const WATCH = { afterMs: 3500 } as const;

export interface WatchFrame {
	readonly ms: number | null;
	readonly others: readonly RemotePlayer[];
	readonly up: ReadonlySet<SeatId>;
	readonly dtMs: number;
	readonly cast?: BoomCast | null;
}

export interface Watch {
	frame(f: WatchFrame): ChaseView | null;
	next(): void;
	readonly who: RemotePlayer | null;
	readonly many: boolean;
}

export function upIn(
	_players: View['players'],
	_roster: readonly RosterEntry[]
): ReadonlySet<SeatId> {
	return new Set();
}

export function createWatch(): Watch {
	return { frame: () => null, next: () => {}, who: null, many: false };
}
