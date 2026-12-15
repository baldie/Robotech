/**
 * The room (#1556, spec sections 4.1 and 4.3): seats, each seat's input queue
 * and press latch, `hello` / `welcome` / `input` / `snap`. Engine-free and
 * socket-free: it takes messages and returns messages, as the local server
 * does, and `tick` is called by whoever drives it (core/net/mp/host).
 *
 * In phase 1a the room is a **relay**: it steps nothing. Each page is the
 * truth about its own craft; the room checks and queues its records, reads
 * one a tick per seat (a press exactly once), and hands every seat the poses
 * the others sent. Phase 4 replaces the relay with a world it steps.
 */
import type { Press } from '../messages';
import type { RoomDown, RosterEntry, SeatId, WireRecord } from './messages';

/** What a seat's tick read: the record taken, and the presses read with it (each once). */
export interface SeatRead {
	readonly record: WireRecord;
	readonly presses: readonly Press[];
}

/** A message for one connection. */
export interface Outgoing {
	readonly to: number;
	readonly message: RoomDown;
}

export interface RoomTick {
	/** The room's tick just run (the first is 1). */
	readonly tick: number;
	readonly out: readonly Outgoing[];
	readonly reads: ReadonlyMap<SeatId, SeatRead>;
}

export interface Room {
	/** One message from a connection, checked at the door: a bad one is dropped. */
	receive(conn: number, message: unknown): readonly Outgoing[];
	/** A connection went away: its seat is freed and the others told. */
	leave(conn: number): readonly Outgoing[];
	tick(): RoomTick;
	readonly ticks: number;
	readonly roster: readonly RosterEntry[];
	/** Records waiting in a seat's queue. */
	queued(seat: SeatId): number;
}

export interface RoomOptions {
	/** Seats in the room (8, as a world will have). */
	readonly seats?: number;
	/** A snapshot every this many ticks (3: 20 a second). */
	readonly snapEvery?: number;
	/** A seat that has sent nothing for this many ticks is let go (a tab closed without a word). */
	readonly silentTicks?: number;
}

export function createRoom(options: RoomOptions = {}): Room {
	// Stub (#1556, test first): seats nobody, reads nothing.
	void options;
	return {
		receive: () => [],
		leave: () => [],
		tick: () => ({ tick: 0, out: [], reads: new Map() }),
		ticks: 0,
		roster: [],
		queued: () => 0
	};
}
