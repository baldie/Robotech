/**
 * The multiplayer harness (#1556, spec section 11): one room, N clients, each
 * on its own simulated pipe, all on one manual clock. No real time, no
 * sockets. `clock: 'host'` ticks the room from the clock at 60 Hz (a hosted
 * world); `clock: 'client'` ticks it once per record its client sends (single
 * player today), so the mode that could regress unseen is tested too.
 */
import type { InputRecord } from '../messages';
import type { CarWorld } from './cars';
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
	/** The city seed each player's page would build alone (#1753, #1765), offered in its hello. */
	readonly citySeeds?: readonly number[];
	/**
	 * What player `i` does on its client tick `tick` (60 a second on the
	 * clock): the record its local server took and its craft's pose after.
	 * Absent: the clients send nothing on their own.
	 */
	readonly script?: (
		player: number,
		tick: number
	) => { record: InputRecord; pose: Pose; cars?: CarWorld } | null;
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
	const clock = createManualClock();
	const room = createRoom();
	const reads: ReadonlyMap<SeatId, SeatRead>[] = [];
	let ticks = 0;
	const tickRoom = () => {
		reads.push(host.tick().reads);
		ticks++;
	};
	const host = createRoomHost(room, {
		heard(_, message) {
			if (options.clock !== 'client') return;
			const m = message as Partial<{ kind: string; records: unknown[] }>;
			if (m?.kind !== 'input' || !Array.isArray(m.records)) return;
			for (let i = 0; i < m.records.length; i++) tickRoom();
		}
	});
	const links: Link<RoomUp, RoomDown>[] = [];
	const clients: MpClient[] = [];
	for (let i = 0; i < options.players; i++) {
		const pipe = Array.isArray(options.pipes) ? options.pipes[i] : options.pipes;
		const sim = createSimTransport<RoomUp, RoomDown>(clock, {
			...(pipe as SimOptions | undefined),
			seed: ((options.seed ?? 1) * 7919 + i * 104729) >>> 0
		});
		host.connect(sim.server);
		links.push(sim.client);
		const seed = options.citySeeds?.[i];
		clients.push(
			createMpClient(sim.client, {
				name: options.names?.[i] ?? `Pilot ${i + 1}`,
				...(seed === undefined ? {} : { seed })
			})
		);
	}
	// Client tick k (and, hosted, the room's tick) falls at (k + 1) steps on the clock.
	let frame = 0;
	const at = (k: number) => ((k + 1) * 1000) / 60;
	const step = () => {
		if (options.script)
			for (let i = 0; i < clients.length; i++) {
				const did = options.script(i, frame);
				if (did) clients[i]!.send(did.record, did.pose, did.cars);
			}
		if (options.clock === 'host') tickRoom();
		frame++;
		clock.at(at(frame), step);
	};
	clock.at(at(0), step);
	return {
		clock,
		room,
		links,
		clients,
		get ticks() {
			return ticks;
		},
		reads,
		run: (ms) => clock.advance(ms)
	};
}
