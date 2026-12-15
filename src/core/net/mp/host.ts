/**
 * The room's driver over links (#1556): each connection's messages in to the
 * room, each message out to its connection. Who calls `tick` is the driver's
 * business (spec section 4.3): the harness's manual clock, a SharedWorker's
 * timer, a page holding the room for a BroadcastChannel.
 */
import type { RoomDown, RoomUp } from './messages';
import type { Outgoing, Room, RoomTick } from './room';
import type { Link } from './sim';

export interface RoomHost {
	/** Seats nothing yet: the link's `hello` does. Returns the connection's id. */
	connect(link: Link<RoomDown, RoomUp>): number;
	/** The room's tick, its messages delivered. */
	tick(): RoomTick;
	/** Drops a connection as if its link closed. */
	disconnect(conn: number): void;
}

export interface HostOptions {
	/** After each message the room took from `conn`: the client-clocked harness ticks on input. */
	readonly heard?: (conn: number, message: unknown) => void;
}

export function createRoomHost(room: Room, options: HostOptions = {}): RoomHost {
	// Stub (#1556, test first): connects nothing.
	void room;
	void options;
	return {
		connect: () => 0,
		tick: () => ({ tick: 0, out: [] as Outgoing[], reads: new Map() }),
		disconnect() {}
	};
}
