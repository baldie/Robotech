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
import type { CeilingBreach } from '../../arrival/arrival';
import { PRESSES, type Press } from '../messages';
import { dropArrival, enqueueArrival, stepArrivalQueue, type QueuedArrival } from './arrival';
import { pickColour } from './colour';
import {
	MP_VERSION,
	type ArrivalAlarm,
	type Pose,
	type RoomDown,
	type RosterEntry,
	type SeatId,
	type WireRecord
} from './messages';
import { assignName } from './names';
import { PARKED_AGAIN, createParkedMemory, createParkedSender } from './parked';
import { encodeSnap } from './snap';
import { clampWire, isRoomUp } from './wire';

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
	/** The seat's acknowledgement, as its snapshots carry it (null before its first record). */
	acked(seat: SeatId): number | null;
	/** The world seed every seat builds its city from (#1753); null until it has one. */
	readonly seed: number | null;
	/** Shared wall doors openness (0 shut .. 1 open), stepped on the 60 Hz tick (#2215). */
	readonly doorsOpen: number;
}

export interface RoomOptions {
	/** Seats in the room (8, as a world will have). */
	readonly seats?: number;
	/** A snapshot every this many ticks (3: 20 a second). */
	readonly snapEvery?: number;
	/** A seat that has sent nothing for this many ticks is let go (a tab closed without a word). */
	readonly silentTicks?: number;
	/**
	 * The world seed (#1753), handed out in every welcome. A room a server
	 * makes is given it, as every part of the world's layout is room state and
	 * never a client's pick (shared worlds, #1548). Absent (the tabs tracer,
	 * whose room has no say of its own), the first hello's seed becomes it.
	 */
	readonly seed?: number;
	/** City wall breach for shared arrival queue, doors openness, and alarm events (#2215). */
	readonly breach?: CeilingBreach;
}

/** Records a seat may hold; past this the oldest are skipped as they arrive. */
const QUEUE_MOST = 20;
/** A queue longer than this is shortened by one skipped record a tick. */
const QUEUE_LONG = 6;
/**
 * Record ticks a seat remembers behind its newest (#1558): a repeat inside
 * this window is known and not taken twice, and anything older is let go.
 * Ten seconds of one record a tick; the client keeps as many unacknowledged.
 */
export const SEEN_WINDOW = 600;

interface Seat {
	readonly id: SeatId;
	readonly conn: number;
	readonly name: string;
	readonly colour: string;
	/** Records not read yet, oldest first, each newer than the last read. */
	readonly queue: WireRecord[];
	/** Presses from skipped and late records, waiting for the next read. */
	readonly latch: Set<Press>;
	/** The last record read: an empty queue repeats its levels. */
	last: WireRecord | null;
	/** Every record tick heard inside `SEEN_WINDOW` of the newest: a repeat is not taken twice (#1558). */
	readonly seen: Set<number>;
	/** The newest record tick heard. */
	newest: number;
	/**
	 * The acknowledgement (#1558): the newest tick held with every tick
	 * before it since the seat's first record. Null before that record.
	 */
	ack: number | null;
	/** The latest pose, whole: a pilot's carries the last parked craft heard (#1758). */
	pose: Pose | null;
	/** What the snapshots have said this seat has parked (#1758). */
	readonly parkedDown: ReturnType<typeof createParkedSender>;
	/** The room's tick when this seat was last heard from. */
	heard: number;
}

export function createRoom(options: RoomOptions = {}): Room {
	const most = options.seats ?? 8;
	const snapEvery = options.snapEvery ?? 3;
	const silentTicks = options.silentTicks ?? 300;
	const seats = new Map<number, Seat>();
	/** Each seat's parked craft as its poses last carried it: they carry it only when it changes (#1758). */
	const parkedUp = createParkedMemory<SeatId>();
	let ticks = 0;
	let nextId = 1;
	let seed: number | null = options.seed ?? null;
	const breach = options.breach ?? null;
	let arrivalQueue: readonly QueuedArrival[] = [];
	let doorsOpen = 0;
	let pendingAlarms: ArrivalAlarm[] = [];
	const roster = (): RosterEntry[] =>
		[...seats.values()]
			.sort((a, b) => a.id - b.id)
			.map(({ id, name, colour }) => ({ id, name, colour }));
	const tellOthers = (except: number | null): Outgoing[] => {
		const list = roster();
		return [...seats.values()]
			.filter((s) => s.conn !== except)
			.map((s) => ({ to: s.conn, message: { kind: 'roster', roster: list } }));
	};
	const skip = (seat: Seat) => {
		const old = seat.queue.shift();
		if (old) for (const p of old.presses) seat.latch.add(p);
	};
	const free = (conn: number): Outgoing[] => {
		const seat = seats.get(conn);
		if (!seat) return [];
		seats.delete(conn);
		parkedUp.forget(seat.id);
		if (breach) arrivalQueue = dropArrival(arrivalQueue, seat.id);
		return tellOthers(null);
	};
	/**
	 * One record heard (#1558): a repeat is dropped; a record newer than the
	 * last read joins the queue in its place; one the room already read past
	 * (lost, then repeated, or overtaken) gives its presses to the latch and
	 * its levels to nobody.
	 */
	const take = (seat: Seat, record: WireRecord) => {
		const t = record.tick;
		if (seat.seen.has(t) || t <= seat.newest - SEEN_WINDOW) return;
		seat.seen.add(t);
		if (t > seat.newest) seat.newest = t;
		const floor = seat.newest - SEEN_WINDOW;
		if (seat.ack === null) seat.ack = t - 1;
		// A hole older than the window will never be filled: acknowledge past it.
		if (seat.ack < floor) seat.ack = floor;
		while (seat.seen.has(seat.ack + 1)) seat.ack++;
		if (seat.seen.size > SEEN_WINDOW * 2)
			for (const s of seat.seen) if (s <= floor) seat.seen.delete(s);
		const read = seat.last?.tick ?? -1;
		if (t <= read) {
			for (const p of record.presses) seat.latch.add(p);
			return;
		}
		let at = seat.queue.length;
		while (at > 0 && seat.queue[at - 1]!.tick > t) at--;
		seat.queue.splice(at, 0, record);
	};
	return {
		receive(conn, message) {
			if (!isRoomUp(message)) return [];
			const seat = seats.get(conn);
			if (message.kind === 'hello') {
				if (message.v !== MP_VERSION)
					return [{ to: conn, message: { kind: 'refused', why: 'version' } }];
				// The first seed heard is the room's for its life (#1753), host gone or not.
				if (seed === null && message.seed !== undefined && (seats.size < most || seat))
					seed = message.seed;
				if (seat)
					return [
						{
							to: conn,
							message: {
								kind: 'welcome',
								v: MP_VERSION,
								you: seat.id,
								tick: ticks,
								roster: roster(),
								seed
							}
						}
					];
				if (seats.size >= most) return [{ to: conn, message: { kind: 'refused', why: 'full' } }];
				const takenColours = [...seats.values()].map((s) => s.colour);
				const takenNames = [...seats.values()].map((s) => s.name);
				const id = nextId++;
				seats.set(conn, {
					id,
					conn,
					name: assignName(message.name, takenNames),
					colour: pickColour(takenColours, message.colour, { seed, joinCount: id }),
					queue: [],
					latch: new Set(),
					last: null,
					seen: new Set(),
					newest: -1,
					ack: null,
					pose: null,
					parkedDown: createParkedSender(),
					heard: ticks
				});
				let arriveDelayMs: number | undefined;
				if (breach) {
					const enq = enqueueArrival(arrivalQueue, id, ticks);
					arrivalQueue = enq.queue;
					arriveDelayMs = enq.delayMs;
				}
				return [
					{
						to: conn,
						message: {
							kind: 'welcome',
							v: MP_VERSION,
							you: id,
							tick: ticks,
							roster: roster(),
							seed,
							...(arriveDelayMs !== undefined ? { arriveDelayMs } : {})
						}
					},
					...tellOthers(conn)
				];
			}
			if (message.kind === 'ping') return [{ to: conn, message: { kind: 'pong', t: message.t } }];
			if (!seat)
				return message.kind === 'input'
					? [{ to: conn, message: { kind: 'refused', why: 'gone' } }]
					: [];
			seat.heard = ticks;
			if (message.kind === 'bye') return free(conn);
			for (const record of message.records) take(seat, clampWire(record));
			while (seat.queue.length > QUEUE_MOST) skip(seat);
			const pose = message.pose;
			if (pose && (!seat.pose || pose.tick > seat.pose.tick))
				seat.pose = parkedUp.fill(seat.id, pose);
			return [];
		},
		leave: free,
		tick() {
			ticks++;
			const out: Outgoing[] = [];
			for (const seat of [...seats.values()])
				if (ticks - seat.heard > silentTicks) out.push(...free(seat.conn));
			const reads = new Map<SeatId, SeatRead>();
			for (const seat of seats.values()) {
				if (seat.queue.length > QUEUE_LONG) skip(seat);
				const record = seat.queue.shift() ?? (seat.last && { ...seat.last, presses: [] });
				if (!record) continue;
				for (const p of record.presses) seat.latch.add(p);
				const presses = PRESSES.filter((p) => seat.latch.has(p));
				seat.latch.clear();
				seat.last = record;
				reads.set(seat.id, { record, presses });
			}
			if (breach) {
				const poses = new Map<SeatId, Pose>();
				for (const seat of seats.values()) if (seat.pose) poses.set(seat.id, seat.pose);
				const step = stepArrivalQueue(arrivalQueue, poses, breach, doorsOpen, ticks, 1000 / 60);
				arrivalQueue = step.queue;
				doorsOpen = step.doorsOpen;
				if (step.alarms.length > 0) pendingAlarms.push(...step.alarms);
			}
			if (ticks % snapEvery === 0) {
				// A seat's parked craft only when it changed, or its turn to ride again (staggered by id) (#1758).
				const snaps = ticks / snapEvery;
				const players = [...seats.values()]
					.filter((s) => s.pose)
					.sort((a, b) => a.id - b.id)
					.map((s) => ({
						id: s.id,
						pose: s.parkedDown.wire(s.pose!, (snaps + s.id) % PARKED_AGAIN === 0)
					}));
				const data = encodeSnap({ tick: ticks, players });
				const alarms = pendingAlarms.length > 0 ? pendingAlarms : undefined;
				pendingAlarms = [];
				for (const seat of seats.values())
					out.push({
						to: seat.conn,
						message: {
							kind: 'snap',
							data,
							ack: seat.ack,
							...(breach ? { doors: doorsOpen } : {}),
							...(alarms ? { alarms } : {})
						}
					});
			}
			return { tick: ticks, out, reads };
		},
		get ticks() {
			return ticks;
		},
		get roster() {
			return roster();
		},
		get seed() {
			return seed;
		},
		get doorsOpen() {
			return doorsOpen;
		},
		queued: (id) => [...seats.values()].find((s) => s.id === id)?.queue.length ?? 0,
		acked: (id) => [...seats.values()].find((s) => s.id === id)?.ack ?? null
	};
}
