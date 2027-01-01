/**
 * The room (#1556, spec sections 4.1 and 4.3): seats, each seat's input queue
 * and press latch, `hello` / `welcome` / `input` / `snap`. Engine-free and
 * socket-free: it takes messages and returns messages, as the local server
 * does, and `tick` is called by whoever drives it (core/net/mp/host).
 *
 * A room is a **relay** unless it is given a world: it steps nothing. Each page
 * is the truth about its own craft; the room checks and queues its records,
 * reads one a tick per seat (a press exactly once), and hands every seat the
 * poses the others sent.
 *
 * With `RoomOptions.world` (#2434, ./roomWorld) it steps that world on the same
 * reads, and is the only truth about every player: a pose or a car a page sends
 * counts for nothing, and each seat is sent its view of the world. Everything
 * else (the seats, their holds, the chat) is the same room.
 *
 * With `RoomOptions.lobby` too (#4494, ./lobby) that world waits for Start: until
 * then nothing of it runs, and nobody is in it. Lost, it goes back to its lobby,
 * a new one in its place.
 */
import type { CeilingBreach } from '../../arrival/arrival';
import { PRESSES, type Press } from '../messages';
import { dropArrival, enqueueArrival, stepArrivalQueue, type QueuedArrival } from './arrival';
import { pickColour, SEAT_COLOURS } from './colour';
import {
	MP_VERSION,
	type ArrivalAlarm,
	type LobbyInfo,
	type Pose,
	type RoomDown,
	type RosterEntry,
	type Screen,
	type SeatId,
	type WireRecord
} from './messages';
import { CARS_AGAIN, createRoomCars } from './cars';
import { cleanChat, sayBucket, takeSay, takeToken, type SayBucket } from './chat';
import { phraseText } from './phrases';
import { takeTyping, typingBucket } from './typing';
import { assignName } from './names';
import { PARKED_AGAIN, createParkedMemory, createParkedSender } from './parked';
import { encodeSnap } from './snap';
import type { RoomWorld } from './roomWorld';
import {
	begins,
	LOBBY_TIMES,
	lobbyInfo,
	newLobby,
	pressStart,
	stepLobby,
	type Lobby,
	type LobbySeat,
	type LobbyTimes
} from './lobby';
import { clampWire, createHandsWatch, isRoomUp } from './wire';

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
	/** A connection went away: holds its seat (or frees it when `holdTicks === 0`). */
	leave(conn: number): readonly Outgoing[];
	tick(): RoomTick;
	readonly ticks: number;
	readonly roster: readonly RosterEntry[];
	/** Seats kept for a player whose connection is gone, from the drop itself (#4429): only their tokens get them back. */
	readonly dropped: readonly SeatId[];
	/** Records waiting in a seat's queue. */
	queued(seat: SeatId): number;
	/** The seat's acknowledgement, as its snapshots carry it (null before its first record). */
	acked(seat: SeatId): number | null;
	/** The world seed every seat builds its city from (#1753); null until it has one. */
	readonly seed: number | null;
	/** Shared wall doors openness (0 shut .. 1 open), stepped on the 60 Hz tick (#2215). */
	readonly doorsOpen: number;
	/** The wave its shared world is on, 1 the first (#3034): the title's list says it. */
	readonly wave: number;
	/** Everybody in its shared world is down at once (#3032): the world is over, and nobody new is seated. */
	readonly lost: boolean;
	/** ...and has been for `lostTicks`: every page has said so, and whoever has the room closes it. */
	readonly ended: boolean;
	/** Its lobby (#4494); null while the game is on, and always in a room without one. */
	readonly lobby: LobbyInfo | null;
}

export interface RoomOptions {
	/** The world's name on the title's list (#4494), said in every welcome. */
	readonly id?: string;
	/** Seats in the room (8, as a world will have). */
	readonly seats?: number;
	/** A snapshot every this many ticks (3: 20 a second). */
	readonly snapEvery?: number;
	/**
	 * A seat that has sent nothing for this many ticks is let go (a tab closed
	 * without a word): 300 (5 s), and in a shared world `HOLD_TICKS`, as long as
	 * one whose connection dropped: a page can freeze for longer than 5 s (#3011).
	 */
	readonly silentTicks?: number;
	/** Ticks a dropped craft holds its last input before entering held state (default 120 = 2 s, #2216). */
	readonly dropCoastTicks?: number;
	/** Ticks a dropped seat is held for reconnect (default 1800 = 30 s, #2216). 0 frees immediately. */
	readonly holdTicks?: number;
	/** Ticks a dropped seat is held when the page went hidden first (default 7200 = 120 s, #2216). */
	readonly hiddenHoldTicks?: number;
	/** Ticks of no active input before an idle warning (default 9000 = 2:30, #2216). */
	readonly idleWarnTicks?: number;
	/** Ticks of no active input before an idle kick (default 10800 = 3:00, #2216). */
	readonly idleKickTicks?: number;
	/**
	 * The world seed (#1753), handed out in every welcome. A room a server
	 * makes is given it, as every part of the world's layout is room state and
	 * never a client's pick (shared worlds, #1548). Absent (the tabs tracer,
	 * whose room has no say of its own), the first hello's seed becomes it.
	 */
	readonly seed?: number;
	/** City wall breach for shared arrival queue, doors openness, and alarm events (#2215). */
	readonly breach?: CeilingBreach;
	/** The world the room steps (#2434, ./roomWorld); absent, the room is a relay. */
	readonly world?: RoomWorld;
	/** Ticks a lost world stays up for its pages to say so (`LOST_TICKS`, #3032). */
	readonly lostTicks?: number;
	/**
	 * Its world begins from a lobby, and comes back to it once it is lost (#4494):
	 * `again` makes the next one. Absent, the world runs from the first `enter`.
	 */
	readonly lobby?: { readonly again: () => RoomWorld; readonly times?: Partial<LobbyTimes> };
	/** Makes a seat's reconnect token; absent, one a stranger could guess (tests, the tabs). */
	readonly token?: () => string;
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
/**
 * Ticks a shared world's player waits behind their first record (#2434): records
 * come three at a time, and one tick without any is a step nobody's hands made.
 */
const BEGIN_AFTER = 2;
/** 2 s at 60 Hz: dropped craft holds its last input before entering held state (#2216). */
export const DROP_COAST_TICKS = 120;
/**
 * The most ticks a player who waited in a shared world is owed (#3011): 5 s of
 * records that were late. More than that, the oldest are skipped.
 */
export const OWED_MOST = 300;
/**
 * The most late records stepped in one tick, over every seat (#3011): each costs
 * the server a player's step, and a stall must not slow the world for the rest.
 */
export const LATE_A_TICK = 2;
/**
 * 1 s at 60 Hz: past this long with no record of theirs, a player in a shared
 * world is said to have stalled, and drawn faded (#3049; David, #3040).
 */
export const STALL_TICKS = 60;
/** A seat not heard from for this many ticks is sent one snapshot a second: they are whole by now (core/net/snapshots). */
const UNHEARD_TICKS = 120;
/** 30 s at 60 Hz: dropped seat held for reconnect (#2216). */
export const HOLD_TICKS = 1800;
/** 120 s at 60 Hz: dropped seat held when page went hidden (`suspend`) first (#2216). */
export const HIDDEN_HOLD_TICKS = 7200;
/** 6 s at 60 Hz (#3032): the last one's MIA stamp lands within two, and there is time to read what is under it. */
export const LOST_TICKS = 360;
/** 2:30 at 60 Hz: idle warning threshold (#2216). */
export const IDLE_WARN_TICKS = 9000;
/** 3:00 at 60 Hz: idle kick threshold (#2216). */
export const IDLE_KICK_TICKS = 10_800;

/** Changes of name and colour a seat may make a second in a lobby (#4494), and at once. */
const ME_PER_SECOND = 4;
const ME_BURST = 8;

function zeroStick(r: WireRecord): WireRecord {
	return {
		tick: r.tick,
		presses: [],
		stick: r.stick
			? {
					intent: {
						pitch: 0,
						yaw: 0,
						roll: 0,
						throttle: 0,
						boost: false,
						ground: r.stick.intent.ground ? { turn: 0, strafe: 0 } : null,
						hop: false,
						crouch: false
					},
					foot: r.stick.foot
						? {
								forward: 0,
								right: 0,
								turn: 0,
								tilt: 0,
								sprint: false,
								jump: false,
								crouch: false,
								use: false,
								radar: false,
								gas: false
							}
						: null
				}
			: null,
		held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
	};
}

interface Seat {
	readonly id: SeatId;
	conn: number | null;
	readonly token: string;
	/** Settled once the game is on; in the lobby the player changes them (#4494). */
	name: string;
	colour: string;
	/** In the lobby, its page has the level loaded (#4494). */
	loaded: boolean;
	/** The seat's rate of changing its name and colour (#4494). */
	meBucket: SayBucket;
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
	/** The room's tick when this seat last sent active (non-neutral) input (#2216). */
	lastActiveTick: number;
	/** Whether its next record is input, for the idle clock (#3216). */
	readonly handsOn: (record: WireRecord) => boolean;
	/** True once the 2:30 idle warning has been sent (#2216). */
	idleWarned: boolean;
	/** True when the page sent `suspend` (hidden tab): stick lets go and drop holds 120 s (#2216). */
	suspended: boolean;
	/** Tick when the connection dropped, or null while connected (#2216). */
	droppedAt: number | null;
	/** Tick when the 2 s coast ends and the seat becomes held (#2216). */
	coastUntil: number;
	/** Tick when the hold expires and the seat is freed (#2216). */
	holdUntil: number;
	/** True once past the 2 s coast and waiting for reconnect (#2216). */
	held: boolean;
	/** The tick of the last pose whose cars were taken (#2489): an older message's are not. */
	carsAt: number;
	/** The seat's chat rate (#2239): one line a second, a burst of two. Quick phrases spend it too (#2240). */
	sayBucket: SayBucket;
	/** The page's count of its `enter`s, the one its records follow (#2434); 0 while it is not in the world. */
	entry: number;
	/** In a shared world, the newest record heard when the page let go: past it, so does its player. */
	letGoAt: number | null;
	/** The tick its player begins on: a little after its first record, for the ones behind it to be here in time. */
	begins: number | null;
	/** Ticks since a record was read that nobody had before; one who cannot wait (`RoomWorld.holds`) is hands off past `dropCoastTicks`. */
	dry: number;
	/** In the shared world, ticks since a record of theirs was there to read (#3049); a let-go stick is none. */
	quiet: number;
	/** Nothing came for `STALL_TICKS` while connected (#3049): so until a record does, through a drop too. */
	stalled: boolean;
	/**
	 * In the shared world, the ticks with no record of theirs, oldest first: true
	 * for one its player waited through (#3011), which a late record is stepped
	 * for; false for one they were moved on through, which it is not (#3042).
	 */
	missed: boolean[];
	/** The seat's typing marker as the room last passed it on (#2240). */
	typing: boolean;
	/** The seat's typing rate (#2240): two edges a second, a burst of two. */
	typingBucket: SayBucket;
}

export function createRoom(options: RoomOptions = {}): Room {
	const most = options.seats ?? 8;
	const snapEvery = options.snapEvery ?? 3;
	let { world } = options;
	const silentTicks = options.silentTicks ?? (world ? HOLD_TICKS : 300);
	const dropCoastTicks = options.dropCoastTicks ?? DROP_COAST_TICKS;
	const holdTicks = options.holdTicks ?? HOLD_TICKS;
	const hiddenHoldTicks = options.hiddenHoldTicks ?? HIDDEN_HOLD_TICKS;
	const idleWarnTicks = options.idleWarnTicks ?? IDLE_WARN_TICKS;
	const idleKickTicks = options.idleKickTicks ?? IDLE_KICK_TICKS;
	const seatsByConn = new Map<number, Seat>();
	const seatsById = new Map<SeatId, Seat>();
	/** The cars the players moved, and who drives which (#2489). */
	const cars = createRoomCars();
	/** Each seat's parked craft as its poses last carried it: they carry it only when it changes (#1758). */
	const parkedUp = createParkedMemory<SeatId>();
	let ticks = 0;
	const lostTicks = options.lostTicks ?? LOST_TICKS;
	/** The tick its shared world was found lost (#3032). */
	let lostAt: number | null = null;
	/** Its lobby (#4494); null while the game is on. */
	let lobby: Lobby | null = options.lobby ? newLobby() : null;
	const lobbyTimes: LobbyTimes = { ...LOBBY_TIMES, ...options.lobby?.times };
	/** The lobby as everybody was last told of it, as JSON. */
	let lobbySaid = '';
	let nextId = 1;
	let seed: number | null = options.seed ?? null;
	const breach = options.breach ?? null;
	let arrivalQueue: readonly QueuedArrival[] = [];
	let doorsOpen = 0;
	let pendingAlarms: ArrivalAlarm[] = [];
	/** What a welcome says of the world (#2434): that there is one, and (#3030) that waves come in it. */
	const sharing = {
		...(options.id === undefined ? {} : { world: options.id }),
		...(world ? { shared: true as const } : {}),
		...(world?.waves ? { waves: true as const } : {})
	};
	const roster = (): RosterEntry[] =>
		[...seatsById.values()]
			.sort((a, b) => a.id - b.id)
			.map(({ id, name, colour, held, stalled, token }) => ({
				id,
				name,
				colour,
				...(held ? { held: true } : {}),
				...(stalled ? { stalled: true } : {}),
				...(world ? { player: world.playerOf(token) } : {})
			}));
	const lobbySeats = (): LobbySeat[] =>
		[...seatsById.values()].map(({ id, conn, lastActiveTick, loaded }) => ({
			id,
			here: conn !== null,
			activeAt: lastActiveTick,
			loaded
		}));
	/** The lobby with whoever is in it now, as a page is told of it. */
	const lobbyNow = (): LobbyInfo | null => {
		if (!lobby) return null;
		const seats = lobbySeats();
		lobby = stepLobby(lobby, seats, ticks);
		return lobbyInfo(lobby, seats, ticks, lobbyTimes);
	};
	const inLobby = () => {
		const now = lobbyNow();
		return now ? { lobby: now } : {};
	};
	const tellLobby = (now: LobbyInfo | null): Outgoing[] => {
		const said = JSON.stringify(now);
		if (said === lobbySaid) return [];
		lobbySaid = said;
		return [...seatsByConn.keys()].map((to) => ({ to, message: { kind: 'lobby', lobby: now } }));
	};
	/** A tick in the lobby (#4494): everybody told what changed, or the game begun. */
	const waitInLobby = (): Outgoing[] => {
		const now = lobbyNow();
		if (!lobby || !begins(lobby, lobbySeats(), ticks)) return tellLobby(now);
		lastHost = lobby.host;
		lobby = null;
		// Nobody is freed for what they did not press while there was nothing to fly.
		for (const seat of seatsById.values()) seat.lastActiveTick = ticks;
		return tellLobby(null);
	};
	/** Who was the host as the game began: after it, they are again. */
	let lastHost: SeatId | null = null;
	/** The world is lost and its end read (#4494): everybody back in the lobby, before a new one. */
	const backToLobby = (again: () => RoomWorld) => {
		world = again();
		lobby = newLobby(lastHost);
		lostAt = null;
		for (const seat of seatsById.values()) {
			outOfWorld(seat);
			seat.entry = 0;
			seat.loaded = false;
			seat.stalled = false;
			seat.lastActiveTick = ticks;
			seat.idleWarned = false;
		}
	};
	/** In the lobby, a new name or colour (#4494): everybody hears of it at once. */
	const lookChanged = (seat: Seat, name?: string, colour?: string): Outgoing[] => {
		const taken = takeToken(seat.meBucket, ticks, ME_PER_SECOND, ME_BURST);
		seat.meBucket = taken.bucket;
		if (!taken.ok) return [];
		const others = [...seatsById.values()].filter((s) => s !== seat);
		if (name !== undefined)
			seat.name = assignName(
				name,
				others.map((s) => s.name)
			);
		const free =
			SEAT_COLOURS.some((c) => c.hex === colour) && !others.some((s) => s.colour === colour);
		if (colour !== undefined && free) seat.colour = colour;
		return tellOthers(null);
	};
	/** What the room has of `seat`'s hands is of a world it is in no more. */
	const outOfWorld = (seat: Seat) => {
		seat.queue.length = 0;
		seat.latch.clear();
		seat.seen.clear();
		seat.last = null;
		seat.newest = -1;
		seat.ack = null;
		seat.letGoAt = null;
		seat.begins = null;
		seat.dry = 0;
		seat.quiet = 0;
		seat.missed = [];
	};
	/** Into the shared world (#2434): the page's records are numbered afresh from here. */
	const enter = (seat: Seat, entry: number, screen: Screen) => {
		if (!world || entry === seat.entry) return;
		world.enter(seat.id, seat.token, screen);
		seat.entry = entry;
		outOfWorld(seat);
		seat.suspended = false;
	};
	/** Whether this tick reads `seat` for the shared world: it is in it, and its page has begun. */
	const plays = (seat: Seat): boolean => {
		if (!world?.has(seat.id) || !seat.entry) return false;
		if (seat.begins === null && seat.queue.length) seat.begins = ticks + BEGIN_AFTER;
		if (seat.begins === null || ticks < seat.begins) return false;
		const next = seat.queue[0]?.tick ?? Infinity;
		if (seat.letGoAt !== null && next > seat.letGoAt) {
			world.letGo(seat.id);
			seat.latch.clear();
			seat.letGoAt = null;
			seat.dry = Infinity;
		}
		seat.dry = seat.queue.length ? 0 : seat.dry + 1;
		seat.quiet = seat.queue.length ? 0 : seat.quiet + 1;
		return true;
	};
	/** Whether `seat`, which `plays`, has just stalled or come back (#3049). A drop alone is no stall: it is `held` in 2 s. */
	const stallTurned = (seat: Seat): boolean => {
		const was = seat.stalled;
		if (!seat.quiet) seat.stalled = false;
		else if (seat.conn !== null && seat.quiet > STALL_TICKS) seat.stalled = true;
		return seat.stalled !== was;
	};
	/** `record` read for `seat`, with every press waiting. */
	const read = (seat: Seat, record: WireRecord): SeatRead => {
		for (const p of record.presses) seat.latch.add(p);
		const presses = PRESSES.filter((p) => seat.latch.has(p));
		seat.latch.clear();
		seat.last = record;
		return { record, presses };
	};
	/**
	 * Which of `missed` the oldest late record in `seat`'s queue is for (#3042).
	 * A record is late only once the queue is long, and the newest late one is for
	 * the newest tick missed: what is older than all of them was a page that made
	 * no records, and none will come for it.
	 */
	const missedAt = ({ missed, queue }: Seat): number =>
		Math.max(0, missed.length - (queue.length - QUEUE_LONG));
	/** Whether `seat`'s player waited through the tick its oldest late record is for. */
	const owed = (seat: Seat): boolean => seat.missed[missedAt(seat)] ?? false;
	const miss = (seat: Seat, waited: boolean) => {
		seat.missed.push(waited);
		if (seat.missed.length > OWED_MOST) seat.missed.shift();
	};
	/**
	 * The seats that step on a late record this tick (#3011): those furthest
	 * behind, `LATE_A_TICK` of them. Not across a let-go stick: that comes between
	 * two of the page's steps, so between two ticks here.
	 */
	const lateSeats = (): ReadonlySet<Seat> =>
		new Set(
			[...seatsById.values()]
				.filter((s) => !s.held && s.queue.length > QUEUE_LONG && owed(s))
				.filter((s) => s.letGoAt === null || s.queue[1]!.tick <= s.letGoAt)
				.sort((a, b) => b.queue.length - a.queue.length)
				.slice(0, LATE_A_TICK)
		);
	const tellOthers = (except: number | null): Outgoing[] => {
		const list = roster();
		return [...seatsByConn.values()]
			.filter((s) => s.conn !== except && s.conn !== null)
			.map((s) => ({ to: s.conn!, message: { kind: 'roster', roster: list } }));
	};
	const skip = (seat: Seat) => {
		if (seat.queue.length > QUEUE_LONG && !owed(seat)) seat.missed.splice(missedAt(seat), 1);
		const old = seat.queue.shift();
		if (old) for (const p of old.presses) seat.latch.add(p);
	};
	const freeSeat = (seat: Seat): Outgoing[] => {
		if (!seatsById.has(seat.id)) return [];
		if (seat.conn !== null) seatsByConn.delete(seat.conn);
		seatsById.delete(seat.id);
		parkedUp.forget(seat.id);
		world?.leave(seat.id);
		if (breach) arrivalQueue = dropArrival(arrivalQueue, seat.id);
		// A car it drove stands where it stopped, nobody in it (#2216 OWN-11, #2489).
		cars.leave(seat.id);
		return tellOthers(null);
	};
	const dropConn = (conn: number): Outgoing[] => {
		const seat = seatsByConn.get(conn);
		if (!seat) return [];
		if (holdTicks <= 0) return freeSeat(seat);
		seatsByConn.delete(conn);
		seat.conn = null;
		const stopped = stopTyping(seat);
		seat.droppedAt = ticks;
		seat.coastUntil = ticks + dropCoastTicks;
		seat.holdUntil = seat.coastUntil + (seat.suspended ? hiddenHoldTicks : holdTicks);
		if (breach) arrivalQueue = dropArrival(arrivalQueue, seat.id);
		if (dropCoastTicks <= 0) {
			seat.held = true;
			return [...stopped, ...tellOthers(null)];
		}
		return stopped;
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
	/**
	 * A chat line (#2239, spec section 7.3): over the rate it is dropped and
	 * the sender alone told; cleaned, it goes to every seat connected in this
	 * room, the sender too. It never reaches a seat's queue or the step.
	 */
	const say = (seat: Seat, raw: string): Outgoing[] => sayClean(seat, cleanChat(raw));
	/** A line already clean (a typed one after `cleanChat`, or a quick phrase's words, #2240). */
	const sayClean = (seat: Seat, text: string): Outgoing[] => {
		if (text === '') return [];
		const taken = takeSay(seat.sayBucket, ticks);
		seat.sayBucket = taken.bucket;
		if (!taken.ok) return seat.conn === null ? [] : [{ to: seat.conn, message: { kind: 'slow' } }];
		// The line ends the typing (#2240): every page, the sender's too, clears it on the chat.
		seat.typing = false;
		return [...seatsById.values()]
			.filter((s) => s.conn !== null)
			.sort((a, b) => a.id - b.id)
			.map((s) => ({ to: s.conn!, message: { kind: 'chat', from: seat.id, text } }));
	};
	/**
	 * The typing marker (#2240, spec section 7.3): an edge (a change from what
	 * the room last passed on) goes to every other seat connected in this room;
	 * the same state again, or one over the seat's two a second, is dropped
	 * without a word. A page paces its own edges, so only a flood is.
	 */
	/**
	 * The room forgets a seat's typing (#2240) when it drops or is seated
	 * again: the others are told it stopped, so no dots outlive the link.
	 */
	const stopTyping = (seat: Seat): Outgoing[] => {
		if (!seat.typing) return [];
		seat.typing = false;
		return [...seatsById.values()]
			.filter((s) => s.conn !== null && s !== seat)
			.sort((a, b) => a.id - b.id)
			.map((s) => ({ to: s.conn!, message: { kind: 'typing', from: seat.id, on: false } }));
	};
	const typing = (seat: Seat, on: boolean): Outgoing[] => {
		if (on === seat.typing) return [];
		const taken = takeTyping(seat.typingBucket, ticks);
		seat.typingBucket = taken.bucket;
		if (!taken.ok) return [];
		seat.typing = on;
		return [...seatsById.values()]
			.filter((s) => s.conn !== null && s !== seat)
			.sort((a, b) => a.id - b.id)
			.map((s) => ({ to: s.conn!, message: { kind: 'typing', from: seat.id, on } }));
	};
	return {
		receive(conn, message) {
			if (!isRoomUp(message)) return [];
			const seat = seatsByConn.get(conn);
			if (message.kind === 'hello') {
				if (message.v !== MP_VERSION)
					return [{ to: conn, message: { kind: 'refused', why: 'version' } }];
				// The first seed heard is the room's for its life (#1753), host gone or not.
				if (seed === null && message.seed !== undefined && (seatsById.size < most || seat))
					seed = message.seed;
				if (seat) {
					// Welcomed again, the page forgets the cars it knew (#2489): it is told of every one.
					cars.join(seat.id);
					return [
						// Seated again, the page starts as not typing (#2240): so does the room.
						...stopTyping(seat),
						{
							to: conn,
							message: {
								kind: 'welcome',
								v: MP_VERSION,
								you: seat.id,
								tick: ticks,
								roster: roster(),
								seed,
								token: seat.token,
								...sharing,
								...inLobby()
							}
						}
					];
				}
				// Token reclaim: token decides who gets a held seat back, never the name (#2216).
				if (message.token !== undefined) {
					const heldSeat = [...seatsById.values()].find(
						(s) => s.conn === null && s.token === message.token
					);
					if (heldSeat) {
						heldSeat.conn = conn;
						heldSeat.droppedAt = null;
						heldSeat.held = false;
						heldSeat.suspended = false;
						heldSeat.heard = ticks;
						heldSeat.lastActiveTick = ticks;
						heldSeat.idleWarned = false;
						// ...and says when it is in the world again.
						heldSeat.entry = 0;
						// The page may have loaded afresh: the level with it (#4494).
						heldSeat.loaded = false;
						// The page may have loaded afresh (#2489): it is told of every car again.
						cars.join(heldSeat.id);
						seatsByConn.set(conn, heldSeat);
						return [
							{
								to: conn,
								message: {
									kind: 'welcome',
									v: MP_VERSION,
									you: heldSeat.id,
									tick: ticks,
									roster: roster(),
									seed,
									token: heldSeat.token,
									...sharing,
									...inLobby()
								}
							},
							...tellOthers(conn)
						];
					}
				}
				// 'busy' and not 'gone', which has a page that was seated ask again at once (#3032).
				if (world?.lost) return [{ to: conn, message: { kind: 'refused', why: 'busy' } }];
				if (seatsById.size >= most)
					return [{ to: conn, message: { kind: 'refused', why: 'full' } }];
				const takenColours = [...seatsById.values()].map((s) => s.colour);
				const takenNames = [...seatsById.values()].map((s) => s.name);
				const id = nextId++;
				// Missing in action when they left, and back in the same wave (#3032): still who they were.
				const known =
					message.token !== undefined &&
					world?.remembers(message.token) &&
					![...seatsById.values()].some((s) => s.token === message.token);
				const seatToken = known
					? message.token!
					: (options.token?.() ?? `s${id}-${seed ?? 0}-${ticks}`);
				const created: Seat = {
					id,
					conn,
					token: seatToken,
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
					heard: ticks,
					lastActiveTick: ticks,
					handsOn: createHandsWatch(),
					idleWarned: false,
					suspended: false,
					droppedAt: null,
					coastUntil: 0,
					holdUntil: 0,
					held: false,
					carsAt: -1,
					entry: 0,
					letGoAt: null,
					begins: null,
					dry: 0,
					quiet: 0,
					stalled: false,
					missed: [],
					sayBucket: sayBucket(ticks),
					typing: false,
					typingBucket: typingBucket(ticks),
					loaded: false,
					meBucket: { tokens: ME_BURST, at: ticks }
				};
				seatsByConn.set(conn, created);
				seatsById.set(id, created);
				cars.join(id);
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
							token: seatToken,
							...sharing,
							...inLobby(),
							...(arriveDelayMs !== undefined ? { arriveDelayMs } : {})
						}
					},
					...tellOthers(conn)
				];
			}
			if (message.kind === 'ping') return [{ to: conn, message: { kind: 'pong', t: message.t } }];
			if (!seat)
				return message.kind === 'input' || message.kind === 'enter'
					? [{ to: conn, message: { kind: 'refused', why: 'gone' } }]
					: [];
			seat.heard = ticks;
			if (message.kind === 'bye') return freeSeat(seat);
			if (lobby) {
				// Whatever a player does, not what their page does by itself (#4494).
				if (['here', 'say', 'phrase', 'typing', 'me', 'start'].includes(message.kind)) {
					seat.lastActiveTick = ticks;
					seat.idleWarned = false;
					seat.suspended = false;
				}
				if (message.kind === 'loaded') seat.loaded = true;
				if (message.kind === 'start')
					lobby = pressStart(lobby, seat.id, lobbySeats(), ticks, lobbyTimes);
				if (message.kind === 'me') return lookChanged(seat, message.name, message.colour);
				// Nobody is in the world yet, and nobody's hands are on anything.
				if (message.kind === 'enter' || message.kind === 'input') return [];
			}
			// The lobby's alone: said as the game began, they come too late.
			if (
				message.kind === 'loaded' ||
				message.kind === 'here' ||
				message.kind === 'start' ||
				message.kind === 'me'
			)
				return [];
			if (message.kind === 'suspend') {
				seat.suspended = true;
				if (world) {
					// After every record before it, as on the page.
					seat.letGoAt = seat.newest;
					return [];
				}
				seat.queue.length = 0;
				if (seat.last) seat.last = zeroStick(seat.last);
				return [];
			}
			if (message.kind === 'say') return say(seat, message.text);
			// A quick phrase (#2240): its words, as a typed line; an unknown id says nothing.
			if (message.kind === 'phrase') return sayClean(seat, phraseText(message.id) ?? '');
			if (message.kind === 'typing') return typing(seat, message.on);
			if (message.kind === 'enter') {
				enter(seat, message.entry, message.screen);
				return [];
			}
			if (world) {
				const said = message.world;
				// Of an earlier `enter`, or none.
				if (!said || !seat.entry || said.entry !== seat.entry) return [];
				world.took(seat.id, said.snap);
				if (said.screen) world.screen(seat.id, said.screen);
			}
			if (message.records.length > 0) seat.suspended = false;
			for (const record of message.records) {
				const clamped = clampWire(record);
				if (seat.handsOn(clamped)) {
					seat.lastActiveTick = ticks;
					seat.idleWarned = false;
				}
				take(seat, clamped);
			}
			while (
				seat.queue.length > QUEUE_MOST &&
				(!owed(seat) || seat.queue.length > QUEUE_MOST + seat.missed.length)
			)
				skip(seat);
			// Where everybody is, the shared world says.
			if (world) return [];
			const pose = message.pose;
			if (pose && (!seat.pose || pose.tick > seat.pose.tick))
				seat.pose = cars.pose(seat.id, parkedUp.fill(seat.id, pose));
			// Cars it changed (#2489): from its newest pose on, so a late message undoes nothing.
			if (pose && message.cars && pose.tick >= seat.carsAt) {
				seat.carsAt = pose.tick;
				cars.up(seat.id, message.cars);
			}
			return [];
		},
		leave: dropConn,
		tick() {
			ticks++;
			const out: Outgoing[] = [];
			for (const seat of [...seatsById.values()]) {
				if (seat.conn !== null) {
					// A hidden page may say nothing at all: in a lobby it is waited for as a dropped one is.
					const silent = lobby && seat.suspended ? hiddenHoldTicks : silentTicks;
					if (ticks - seat.heard > silent) {
						out.push(...freeSeat(seat));
						continue;
					}
					const idle = ticks - seat.lastActiveTick;
					const warn = lobby ? lobbyTimes.idleWarn : idleWarnTicks;
					const kick = lobby ? lobbyTimes.idleKick : idleKickTicks;
					if (!seat.idleWarned && idle >= warn) {
						seat.idleWarned = true;
						out.push({
							to: seat.conn,
							message: {
								kind: 'idleWarning',
								secondsLeft: Math.max(0, Math.ceil((kick - idle) / 60))
							}
						});
					}
					if (idle >= kick) {
						out.push({ to: seat.conn, message: { kind: 'bye', why: 'idle' } });
						out.push(...freeSeat(seat));
					}
				} else {
					if (ticks > seat.holdUntil) {
						out.push(...freeSeat(seat));
					} else if (ticks > seat.coastUntil && !seat.held) {
						seat.held = true;
						out.push(...tellOthers(null));
					}
				}
			}
			const reads = new Map<SeatId, SeatRead>();
			if (lobby) {
				out.push(...waitInLobby());
				return { tick: ticks, out, reads };
			}
			const hands = new Map<SeatId, SeatRead | null | 'held' | 'gone'>();
			const late = new Map<SeatId, SeatRead>();
			const behind = lateSeats();
			let turned = false;
			for (const seat of seatsById.values()) {
				if (seat.held) {
					hands.set(seat.id, 'gone');
					continue;
				}
				if (world && !plays(seat)) continue;
				if (world && stallTurned(seat)) turned = true;
				if (world && !seat.queue.length && world.holds(seat.id)) {
					miss(seat, true);
					hands.set(seat.id, 'held');
					continue;
				}
				if (world && !seat.queue.length) miss(seat, false);
				if (behind.has(seat)) {
					seat.missed.splice(missedAt(seat), 1);
					late.set(seat.id, read(seat, seat.queue.shift()!));
				} else if (seat.queue.length > QUEUE_LONG && !owed(seat)) skip(seat);
				const record = seat.queue.shift() ?? (seat.last && { ...seat.last, presses: [] });
				if (!record) continue;
				const now = read(seat, record);
				reads.set(seat.id, now);
				hands.set(seat.id, seat.dry > dropCoastTicks ? null : now);
			}
			if (turned) out.push(...tellOthers(null));
			world?.step(ticks, hands, late);
			if (world?.lost) lostAt ??= ticks;
			if (options.lobby && lostAt !== null && ticks - lostAt >= lostTicks) {
				backToLobby(options.lobby.again);
				out.push(...tellOthers(null), ...tellLobby(lobbyNow()));
				return { tick: ticks, out, reads };
			}
			if (breach) {
				const poses = new Map<SeatId, Pose>();
				for (const seat of seatsById.values()) if (seat.pose) poses.set(seat.id, seat.pose);
				const step = stepArrivalQueue(arrivalQueue, poses, breach, doorsOpen, ticks, 1000 / 60);
				arrivalQueue = step.queue;
				doorsOpen = step.doorsOpen;
				if (step.alarms.length > 0) pendingAlarms.push(...step.alarms);
			}
			if (world) {
				if (ticks % snapEvery === 0)
					for (const seat of seatsByConn.values()) {
						if (ticks - seat.heard > UNHEARD_TICKS && ticks % 60 !== 0) continue;
						const said = seat.entry ? world.snap(seat.id, ticks) : null;
						if (!said) continue;
						const { entry, ack, last } = seat;
						const message = {
							kind: 'world',
							entry,
							ack,
							read: last?.tick ?? null,
							...said
						} as const;
						out.push({ to: seat.conn!, message });
					}
			} else if (ticks % snapEvery === 0) {
				// A seat's parked craft only when it changed, or its turn to ride again (staggered by id) (#1758).
				const snaps = ticks / snapEvery;
				const players = [...seatsById.values()]
					.filter((s) => s.pose)
					.sort((a, b) => a.id - b.id)
					.map((s) => ({
						id: s.id,
						pose: s.parkedDown.wire(s.pose!, (snaps + s.id) % PARKED_AGAIN === 0)
					}));
				const data = encodeSnap({ tick: ticks, players });
				if (snaps % CARS_AGAIN === 0) cars.again();
				const alarms = pendingAlarms.length > 0 ? pendingAlarms : undefined;
				pendingAlarms = [];
				for (const seat of seatsByConn.values()) {
					const told = cars.down(seat.id);
					out.push({
						to: seat.conn!,
						message: {
							kind: 'snap',
							data,
							ack: seat.ack,
							...(breach ? { doors: doorsOpen } : {}),
							...(alarms ? { alarms } : {}),
							...(told.length ? { cars: told } : {})
						}
					});
				}
			}
			return { tick: ticks, out, reads };
		},
		get ticks() {
			return ticks;
		},
		get roster() {
			return roster();
		},
		get dropped() {
			return [...seatsById.values()].filter((s) => s.conn === null).map((s) => s.id);
		},
		get seed() {
			return seed;
		},
		get doorsOpen() {
			return doorsOpen;
		},
		get wave() {
			return world?.wave ?? 1;
		},
		get lost() {
			return !!world?.lost;
		},
		get ended() {
			return lostAt !== null && ticks - lostAt >= lostTicks;
		},
		get lobby() {
			const seats = lobbySeats();
			return lobby && lobbyInfo(stepLobby(lobby, seats, ticks), seats, ticks, lobbyTimes);
		},
		queued: (id) => seatsById.get(id)?.queue.length ?? 0,
		acked: (id) => seatsById.get(id)?.ack ?? null
	};
}
