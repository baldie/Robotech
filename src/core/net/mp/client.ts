/**
 * A page's end of the room (#1556): says hello, sends its records three to a
 * message with its craft's latest pose, and keeps the poses the room sends
 * for every other seat, drawn 100 ms back (core/net/mp/interp). Its own craft
 * is the page's: the room's word about its own seat is never used.
 */
import type { InputRecord } from '../messages';
import type { Pose, RoomDown, RoomUp, RosterEntry, SeatId } from './messages';
import type { Link } from './sim';

/** Another seat as the page draws it. */
export interface RemotePlayer {
	readonly id: SeatId;
	readonly name: string;
	readonly colour: string;
	readonly pose: Pose;
}

export interface MpClient {
	/** The seat the room gave this page; null before the welcome. */
	readonly you: SeatId | null;
	readonly roster: readonly RosterEntry[];
	/** Why the room refused this page, or null. */
	readonly refused: string | null;
	/** One local fixed tick: the record the local server took, and the craft's pose after it. */
	send(record: InputRecord, pose: Pose | null): void;
	/** Tells the room this page is still here (a hidden tab sends no records). */
	keepAlive(): void;
	/** The latest pose the room sent for `id`, undrawn; null for this page's own seat. */
	latest(id: SeatId): Pose | null;
	/** Every other seat, drawn at `atMs` (render time, 100 ms behind the newest pose). */
	remotes(atMs: number): readonly RemotePlayer[];
	/** Leaves the room. */
	close(): void;
}

export interface MpClientOptions {
	readonly name: string;
}

export function createMpClient(link: Link<RoomUp, RoomDown>, options: MpClientOptions): MpClient {
	// Stub (#1556, test first): never joins, never sends.
	void link;
	void options;
	return {
		you: null,
		roster: [],
		refused: null,
		send() {},
		keepAlive() {},
		latest: () => null,
		remotes: () => [],
		close() {}
	};
}
