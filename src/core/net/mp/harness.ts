/**
 * The multiplayer harness (#1556, spec section 11): one room, N clients, each
 * on its own simulated pipe, all on one manual clock. No real time, no
 * sockets. `clock: 'host'` ticks the room from the clock at 60 Hz (a hosted
 * world); `clock: 'client'` ticks it once per record its client sends (single
 * player today), so the mode that could regress unseen is tested too.
 */
import type { InputRecord } from '../messages';
import { createMpClient, type MpClient } from './client';
import { createManualClock, type ManualClock } from './clock';
import { createRoomHost } from './host';
import type { Pose, RoomDown, RoomUp, SeatId } from './messages';
import { createRoom, type Room, type SeatRead } from './room';
import { createSimTransport, type Link, type SimOptions } from './sim';

export interface HarnessOptions {
	readonly players: number;
	/** Each player's pipe: one for all, or one each. */
	readonly pipes?: SimOptions | readonly SimOptions[];
	/** Seeds every pipe (each player's from this and its index). */
	readonly seed?: number;
	readonly clock: 'host' | 'client';
	readonly names?: readonly string[];
	/**
	 * What player `i` does on its client tick `tick` (60 a second on the
	 * clock): the record its local server took and its craft's pose after.
	 * Absent: the clients send nothing on their own.
	 */
	readonly script?: (player: number, tick: number) => { record: InputRecord; pose: Pose } | null;
}

export interface Harness {
	readonly clock: ManualClock;
	readonly room: Room;
	/** Each player's own end of its pipe, for raw messages. */
	readonly links: readonly Link<RoomUp, RoomDown>[];
	readonly clients: readonly MpClient[];
	/** The room's ticks so far. */
	readonly ticks: number;
	/** What the room handed each seat, tick by tick. */
	readonly reads: readonly ReadonlyMap<SeatId, SeatRead>[];
	/** Moves the clock on `ms`. */
	run(ms: number): void;
}

export function createHarness(options: HarnessOptions): Harness {
	// Stub (#1556, test first): a harness whose clock and room never move.
	void options;
	void createMpClient;
	void createManualClock;
	void createRoomHost;
	void createSimTransport;
	return {
		clock: { now: 0, at() {}, advance() {} },
		room: createRoom(),
		links: [],
		clients: [],
		ticks: 0,
		reads: [],
		run() {}
	};
}
