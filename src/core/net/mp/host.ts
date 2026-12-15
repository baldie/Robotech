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
	const links = new Map<number, Link<RoomDown, RoomUp>>();
	let next = 1;
	const deliver = (out: readonly Outgoing[]) => {
		for (const o of out) {
			const link = links.get(o.to);
			if (link?.open) link.send(o.message);
		}
	};
	const drop = (conn: number) => {
		if (!links.delete(conn)) return;
		deliver(room.leave(conn));
	};
	return {
		connect(link) {
			const conn = next++;
			links.set(conn, link);
			link.onMessage((message) => {
				if (!links.has(conn)) return;
				deliver(room.receive(conn, message));
				options.heard?.(conn, message);
			});
			link.onClose(() => drop(conn));
			return conn;
		},
		tick() {
			const t = room.tick();
			deliver(t.out);
			return t;
		},
		disconnect: drop
	};
}
