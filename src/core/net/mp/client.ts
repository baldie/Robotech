/**
 * A page's end of the room (#1556): says hello, sends its records three to a
 * message with its craft's latest pose, and keeps the poses the room sends
 * for every other seat, drawn 100 ms back (core/net/mp/interp). Its own craft
 * is the page's: the room's word about its own seat is never used.
 *
 * Re-sends (#1558, spec section 4.3): it keeps the records the room has not
 * acknowledged. On a link that can lose a message (`Link.lossy`) every
 * message, a keep-alive too, repeats the oldest of them; on an ordered,
 * reliable link a repeat is bytes for nothing, so they are sent again only
 * once, after the room seats this page again.
 */
import type { RunAct } from '../acts';
import type { InputRecord } from '../messages';
import { PAPER_WHITE } from '../radarMark';
import { createPageCars, type CarWorld } from './cars';
import { LOG_LINES } from './chat';
import { createPoseTrack, type PoseTrack } from './interp';
import {
	MP_VERSION,
	type ArrivalAlarm,
	type LobbyInfo,
	type Pose,
	type Refusal,
	type RoomDown,
	type RoomUp,
	type RosterEntry,
	type Screen,
	type SeatId,
	type WireRecord,
	type WorldBiome
} from './messages';
import { PARKED_AGAIN, createParkedMemory, createParkedSender } from './parked';
import { NO_NAME } from './names';
import { decodeSnap } from './snap';
import { createTypingSender } from './typing';
import { RECORDS_MAX, createHandsWatch, isRoomDown, toWire } from './wire';
import type { Link } from './sim';

/** Another seat as the page draws it. */
export interface RemotePlayer {
	readonly id: SeatId;
	readonly name: string;
	readonly colour: string;
	readonly pose: Pose;
	/** True while the seat is held after a drop (#2216): drawn faded and stopped. */
	readonly held?: boolean;
	/** True while the seat's page has stalled (#3049): drawn faded, still to be hit. */
	readonly stalled?: boolean;
}

/**
 * A chat line as the page keeps it (#2239): who said it, as the roster named
 * and coloured them when it arrived, and a number that only grows, so the
 * view can tell a new line from one it has drawn.
 */
export interface ChatLine {
	readonly seq: number;
	readonly from: SeatId;
	readonly name: string;
	readonly colour: string;
	readonly text: string;
}

/** `sessionStorage` key for the per-tab reconnect token (#2216). */
export const TOKEN_STORAGE_KEY = 'robotech.mp.token';

type TokenStore = Pick<Storage, 'getItem' | 'setItem'>;

export function loadSessionToken(store: TokenStore | null | undefined): string | null {
	try {
		const v = store?.getItem(TOKEN_STORAGE_KEY);
		return v ? v : null;
	} catch {
		return null;
	}
}

export function saveSessionToken(store: TokenStore | null | undefined, token: string): void {
	try {
		store?.setItem(TOKEN_STORAGE_KEY, token);
	} catch {
		// Private mode or blocked storage: ignore.
	}
}

export interface MpClient {
	/** The seat the room gave this page; null before the welcome. */
	readonly you: SeatId | null;
	readonly roster: readonly RosterEntry[];
	/**
	 * The room's world seed (#1753), from its welcome: the city this page
	 * builds. Null before the welcome, or from a room that has none.
	 */
	readonly seed: number | null;
	/** Per-tab reconnect token from the room's welcome (#2216), or null. */
	readonly token: string | null;
	/** Why the room refused this page, or null. */
	readonly refused: Refusal | null;
	/** Seconds left from the 2:30 idle warning (#2216), or null. */
	readonly idleWarning: number | null;
	/** Reason the server ended this seat (e.g. 'idle', #2216), or null. */
	readonly kicked: 'idle' | 'closed' | null;
	/** One local fixed tick: the record the local server took, and the craft's pose after it. */
	send(record: InputRecord, pose: Pose | null, cars?: CarWorld): void;
	/**
	 * What this page's run has not heard of the shared cars (#2489), to apply
	 * before its next step; null for nothing new.
	 */
	carsAct(world: CarWorld): RunAct | null;
	/** Tells the room this page is still here (a hidden tab sends no records), and where it last was. */
	keepAlive(): void;
	/** Tells the room the page went hidden or menu opened: stick lets go, and a drop with no record since holds 120 s (#2216). */
	suspend(): void;
	/** The latest pose the room sent for `id`, undrawn; null for this page's own seat. */
	latest(id: SeatId): Pose | null;
	/** Every other seat, drawn at `atMs` (render time, 100 ms behind the newest pose). */
	remotes(atMs: number): readonly RemotePlayer[];
	/** Records sent that the room has not acknowledged yet. */
	readonly unacked: number;
	/** Shared wall doors openness (0 shut .. 1 open) from the room's latest snapshot (#2215). */
	readonly doorsOpen: number;
	/** Delay in ms before this joiner's arrival slot begins (#2215). */
	readonly arriveDelayMs: number;
	/** Says a line (#2239): the room cleans it and passes it on, or answers `slow`. */
	say(text: string): void;
	/** The last `LOG_LINES` chat lines the room passed on, this page's own too, oldest first (#2239). */
	readonly chat: readonly ChatLine[];
	/** How many of this page's lines the room dropped for the rate (#2239): the view says "Slow down" on a change. */
	readonly slowed: number;
	/** Says quick phrase `id` (#2240, core/net/mp/phrases): the room passes on its words as a line. */
	phrase(id: number): void;
	/**
	 * Whether this page's player is typing at `nowMs` (#2240), each frame: only
	 * its edges go up, paced under the room's cap.
	 */
	typing(on: boolean, nowMs: number): void;
	/** The other seats typing now (#2240): the view draws their dots. */
	readonly typers: ReadonlySet<SeatId>;
	/**
	 * The seats this page has muted (#2241, spec section 7.3): local only, for
	 * the life of the seat. Their lines, phrases and dots are not shown here.
	 */
	readonly muted: ReadonlySet<SeatId>;
	/** Mutes (or unmutes) seat `id` on this page alone; never this page's own seat. */
	mute(id: SeatId, on: boolean): void;
	/** The room steps one world (#2434): the page plays in it through ./sharedClient. */
	readonly shared: boolean;
	/** The Intruders come in that world (#3030). */
	readonly waves: boolean;
	/** Into the shared world (#2434), its snapshots to `end`; again by itself whenever the room seats this page anew. */
	enter(end: WorldEnd): void;
	/** Into it again, for a new craft after MIA. */
	reenter(): void;
	/**
	 * One tick's hands, in a shared world. Nothing goes up between an `enter`
	 * and its answer. False while the room has freed or refused this seat and
	 * has not seated this page again (#3216, #3802): the page is out of the world.
	 */
	hands(record: WireRecord): boolean;
	/** The page's menu closed (#3029): a player whose seat was freed for idling wants back in. */
	comeBack(): void;
	/** The stick let go, after every record so far. */
	letGo(): void;
	/** The other players as a shared world's snapshot has them, all of them: whoever is not there is drawn no more (#3032). */
	others(players: readonly { readonly id: SeatId; readonly pose: Pose }[]): void;
	/** Which world this is (#4494), by the room's word or the one asked for; null if neither says. */
	readonly world: string | null;
	/** The world's lobby (#4494); null while the game is on. */
	readonly lobby: LobbyInfo | null;
	/** Hears the lobby each time the room says it, null as the game begins. Returns the way to stop. */
	onLobby(listener: (lobby: LobbyInfo | null) => void): () => void;
	/** In the lobby: a new name or colour. */
	me(look: { readonly name?: string; readonly colour?: string }): void;
	/** In the lobby: this page has the level loaded. Said again by itself to a room that seats it anew. */
	loaded(): void;
	/** In the lobby: somebody is at this page. */
	here(): void;
	/** In the lobby: Start was pressed. */
	start(): void;
	/** The page is about to start over and come back for its seat (#4494): `close` says no goodbye. */
	keepSeat(): void;
	/** Leaves the room. */
	close(): void;
}

/** The page's end of a shared world, as the room's client reads it. */
export interface WorldEnd {
	take(message: Extract<RoomDown, { kind: 'world' }>): void;
	/** The last snapshot taken. */
	readonly snap: number | null;
	screen(): Screen;
}

export interface MpClientOptions {
	readonly name: string;
	/**
	 * The city seed this page would build alone (#1753): its `?cityseed=` pin or
	 * a fresh one. Offered in the hello; the room's own, from the welcome, wins.
	 */
	readonly seed?: number;
	/** Optional colour hex pick (#2213); the server grants it if free, or the lowest free one. */
	readonly colour?: string;
	/** Optional target world id (#2214); absent joins the server's best fresh world. */
	readonly world?: string;
	/** Optional reconnect token from a prior session (#2216). */
	readonly token?: string;
	/** Asks for a new world there (#4494), in place of `world`. */
	readonly create?: WorldBiome;
	/** Each welcome (#1753): the room's world seed, once this page is seated. */
	readonly welcomed?: (seed: number | null) => void;
	/** Called when the room emits a positioned arrival alarm event (#2215). */
	readonly onAlarm?: (alarm: ArrivalAlarm) => void;
	/** Called when the room sends a 2:30 idle warning (#2216). */
	readonly onIdleWarning?: (secondsLeft: number) => void;
	/** Called when the room frees the seat (e.g. 3:00 idle kick, #2216). */
	readonly onKicked?: (why: 'idle' | 'closed') => void;
}

/** Records a message carries in play: 20 messages a second. */
const RECORDS_A_MESSAGE = 3;
/** Unacknowledged records kept, oldest let go first: as many as the room remembers (room `SEEN_WINDOW`). */
const UNACKED_MOST = 600;
/** Ticks to wait before asking for a seat again after `full` (#3802): stops rapid taps from flooding the room. */
const RETRY_WAIT_TICKS = 60;

export function createMpClient(link: Link<RoomUp, RoomDown>, options: MpClientOptions): MpClient {
	let you: SeatId | null = null;
	let roster: readonly RosterEntry[] = [];
	let refused: Refusal | null = null;
	let seed: number | null = null;
	let token: string | null = options.token ?? null;
	let idleWarning: number | null = null;
	let kicked: 'idle' | 'closed' | null = null;
	/** A `hello` asking for a new seat after being freed or turned away is on its way (#3802). */
	let asking = false;
	/** Hands have stayed on the controls since the last seat request (#3802): stops holding a stick from looping on `full`. */
	let heldHands = false;
	/** Ticks to wait before asking again after a `full` refusal (#3802). */
	let retryWait = 0;
	/** The room's own reading of these records (#3216): both must call the same ones input. */
	const handsOn = createHandsWatch();
	/** Whether asking for a new seat can still succeed: a closed seat, a lost world or a version mismatch cannot (#3802). */
	const canRejoin = () => kicked !== 'closed' && (refused === null || refused === 'full');
	const askSeat = (): boolean => {
		if (asking || retryWait > 0 || !canRejoin()) return false;
		asking = true;
		reseat = true;
		hello();
		return true;
	};
	/**
	 * Hears a record: input ends the idle warning, and asks once for a new seat
	 * when freed or turned away as full (#3216, #3802). False while this page has
	 * no seat (kicked or refused): nothing goes up and a shared world stands still.
	 */
	const heardHands = (record: WireRecord): boolean => {
		const active = handsOn(record);
		if (active) idleWarning = null;
		if (retryWait > 0) retryWait--;
		if (!kicked && !refused) return true;
		if (!active) {
			heldHands = false;
			return false;
		}
		if (!heldHands && askSeat()) heldHands = true;
		return false;
	};
	let doorsOpen = 0;
	let arriveDelayMs = 0;
	let batch: WireRecord[] = [];
	let pose: Pose | null = null;
	/** Records sent and not acknowledged, oldest first. */
	let unacked: WireRecord[] = [];
	/** The room let this page go: send the unacknowledged records again on the next welcome. */
	let reseat = false;
	/** The room has seated this page at least once. */
	let seated = false;
	/**
	 * The room's shared world (#2434): the page's end of it, how many times it
	 * has gone in, and whether the last is still to be answered.
	 */
	let steps = false;
	/** The Intruders come in it (#3030). */
	let waves = false;
	let end: WorldEnd | null = null;
	let entry = 0;
	let awaiting = false;
	/** The screen as the room last heard it, as JSON. */
	let screenSaid = '';
	const enter = () => {
		if (!end) return;
		entry++;
		awaiting = true;
		batch = [];
		unacked = [];
		sayEnter();
	};
	const sayEnter = () => {
		const screen = end!.screen();
		screenSaid = JSON.stringify(screen);
		send({ kind: 'enter', entry, screen });
	};
	/** What rides on a shared world's records: the last snapshot taken, and the screen when it is news. */
	const worldPart = () => {
		if (!end || !entry) return {};
		const screen = end.screen();
		const said = JSON.stringify(screen);
		const news = link.lossy || said !== screenSaid;
		screenSaid = said;
		return { world: { entry, snap: end.snap, ...(news ? { screen } : {}) } };
	};
	/** Another seat's newest pose, for its track. */
	const heardPose = (id: SeatId, pose: Pose) => {
		latest.set(id, pose);
		let track = tracks.get(id);
		if (!track) tracks.set(id, (track = createPoseTrack()));
		track.push(pose);
	};
	/** The chat log (#2239): the last `LOG_LINES` lines, oldest first. */
	let chat: readonly ChatLine[] = [];
	let chatSeq = 0;
	let slowed = 0;
	/** The other seats typing now (#2240), and this page's own edges, paced. */
	const typers = new Set<SeatId>();
	/** The seats this page muted (#2241): local only, dropped when the seat is gone. */
	const muted = new Set<SeatId>();
	const typingUp = createTypingSender();
	const tracks = new Map<SeatId, PoseTrack>();
	const latest = new Map<SeatId, Pose>();
	/** The parked craft rides up only when it changes, and every `PARKED_AGAIN`th message (#1758). */
	const parkedUp = createParkedSender();
	let messages = 0;
	/** And comes down the same way: each seat's last one, filled back in (#1758). */
	const parkedDown = createParkedMemory<SeatId>();
	/** The shared cars (#2489): what the room says of them, and what this page's run changed. */
	const shared = createPageCars();
	let carsTick = -1;
	const wireCars = () => {
		const cars = pose ? shared.up() : [];
		return cars.length ? { cars } : {};
	};
	const wirePose = (due: boolean) => pose && parkedUp.wire(pose, due);
	const send = (m: RoomUp) => {
		if (link.open) link.send(m);
	};
	/** Who this page is, as it last said (#4494): a room that seats it anew hears the same. */
	let look: { readonly name: string; readonly colour?: string } = {
		name: options.name,
		...(options.colour === undefined ? {} : { colour: options.colour })
	};
	/** The world's lobby (#4494), who listens to it, and whether the level is in here. */
	let lobby: LobbyInfo | null = null;
	const lobbyEars = new Set<(lobby: LobbyInfo | null) => void>();
	const heardLobby = (now: LobbyInfo | null) => {
		if (now === null && lobby === null) return;
		lobby = now;
		for (const hear of [...lobbyEars]) hear(now);
	};
	let world: string | null = options.world ?? null;
	let levelIn = false;
	/** This page starts over and comes back: its seat is kept as a dropped one's is. */
	let back = false;
	const hello = () =>
		send({
			kind: 'hello',
			v: MP_VERSION,
			...look,
			...(options.seed === undefined ? {} : { seed: options.seed }),
			...(options.create !== undefined && !seated ? { create: options.create } : {}),
			...(options.world === undefined ? {} : { world: options.world }),
			...(token ? { token } : {})
		});
	/** Records and the latest pose, with the oldest unacknowledged repeated ahead of them on a lossy link. */
	const input = (records: WireRecord[]) => {
		const room = link.lossy ? RECORDS_MAX - records.length : 0;
		const repeats = room > 0 ? unacked.slice(0, room) : [];
		send({
			kind: 'input',
			records: [...repeats, ...records],
			pose: wirePose(messages++ % PARKED_AGAIN === 0),
			...wireCars(),
			...worldPart()
		});
		unacked.push(...records);
		if (unacked.length > UNACKED_MOST) unacked = unacked.slice(-UNACKED_MOST);
	};
	/** Every unacknowledged record once, a message at a time (after the room seats this page again). */
	const resend = () => {
		for (let i = 0; i < unacked.length; i += RECORDS_MAX)
			send({ kind: 'input', records: unacked.slice(i, i + RECORDS_MAX), pose: wirePose(i === 0) });
	};
	const off = link.onMessage((m) => {
		if (!isRoomDown(m)) return;
		switch (m.kind) {
			case 'welcome':
				you = m.you;
				roster = m.roster;
				refused = null;
				seated = true;
				idleWarning = null;
				kicked = null;
				asking = false;
				heldHands = false;
				retryWait = 0;
				if (m.token !== undefined) token = m.token;
				// A new seat knows nothing parked: the next pose carries it.
				parkedUp.reset();
				shared.reset();
				carsTick = -1;
				// Nor anyone typing (#2240): the room tells this page afresh, and forgot its own.
				typingUp.reset();
				typers.clear();
				seed = m.seed;
				arriveDelayMs = m.arriveDelayMs ?? 0;
				steps = !!m.shared;
				waves = !!m.waves;
				// A new seat in a shared world has a new craft: what was flown before it is over.
				if (reseat && !steps) resend();
				reseat = false;
				world = m.world ?? world;
				heardLobby(m.lobby ?? null);
				if (m.lobby && levelIn) send({ kind: 'loaded' });
				options.welcomed?.(m.seed);
				enter();
				return;
			case 'idleWarning':
				idleWarning = m.secondsLeft;
				options.onIdleWarning?.(m.secondsLeft);
				return;
			case 'bye':
				kicked = m.why;
				you = null;
				asking = false;
				heldHands = false;
				retryWait = 0;
				batch = [];
				options.onKicked?.(m.why);
				return;
			case 'chat': {
				// A muted seat's lines are not shown here (#2241): local only, the room still passes them on.
				if (muted.has(m.from)) return;
				// Named and coloured as the roster has the sender now: a line outlives its seat.
				const who = roster.find((r) => r.id === m.from);
				const line: ChatLine = {
					seq: ++chatSeq,
					from: m.from,
					name: who?.name ?? NO_NAME,
					colour: who?.colour ?? PAPER_WHITE,
					text: m.text
				};
				chat = [...chat, line].slice(-LOG_LINES);
				// The line ends the sender's dots (#2240), as the room ends its typing.
				typers.delete(m.from);
				if (m.from === you) typingUp.said();
				return;
			}
			case 'lobby':
				heardLobby(m.lobby);
				return;
			case 'typing':
				if (m.from === you || muted.has(m.from)) return;
				if (m.on) typers.add(m.from);
				else typers.delete(m.from);
				return;
			case 'slow':
				slowed++;
				return;
			case 'roster':
				roster = m.roster;
				// Nobody gone or held is typing (#2240).
				for (const id of [...typers])
					if (!roster.some((r) => r.id === id && !r.held)) typers.delete(id);
				// Mute lasts the life of the seat (#2241): a held seat keeps it, a gone one forgets it.
				for (const id of [...muted]) if (!roster.some((r) => r.id === id)) muted.delete(id);
				for (const id of [...tracks.keys()])
					if (!roster.some((r) => r.id === id)) {
						tracks.delete(id);
						latest.delete(id);
						parkedDown.forget(id);
					}
				return;
			case 'refused':
				// The room let this page go (a long hidden tab): take a new seat.
				// Not so a world that closed before it ever seated this page (#3023): asking again gets the same.
				if (m.why === 'gone' && (seated || options.world === undefined)) {
					// What was on its way when the room freed or refused the seat is no wish to come back (#3216, #3802).
					if (kicked || refused) return;
					// Already asked. A pipe that can lose a message may have lost that `hello`: `gone` again says so.
					if (asking && !link.lossy) return;
					you = null;
					reseat = true;
					asking = true;
					hello();
				} else {
					refused = m.why;
					you = null;
					asking = false;
					heldHands = true;
					reseat = false;
					batch = [];
					if (m.why === 'full') retryWait = RETRY_WAIT_TICKS;
				}
				return;
			case 'snap': {
				const ack = m.ack;
				if (ack !== null) unacked = unacked.filter((r) => r.tick > ack);
				if (m.doors !== undefined) doorsOpen = m.doors;
				if (m.alarms) for (const alarm of m.alarms) options.onAlarm?.(alarm);
				const snap = decodeSnap(m.data);
				if (!snap) return;
				// Who drives what is the newest snapshot's word: one overtaken on the way changes nothing.
				if (snap.tick > carsTick) {
					carsTick = snap.tick;
					shared.poses(snap.players, you);
				}
				if (m.cars) shared.heard(m.cars, you);
				for (const p of snap.players) {
					if (p.id === you) continue;
					heardPose(p.id, parkedDown.fill(p.id, p.pose));
				}
				return;
			}
			case 'world': {
				// Of an `enter` before the last.
				if (!end || m.entry !== entry) return;
				awaiting = false;
				const { ack } = m;
				if (ack !== null) unacked = unacked.filter((r) => r.tick > ack);
				end.take(m);
			}
		}
	});
	hello();
	return {
		get you() {
			return you;
		},
		get roster() {
			return roster;
		},
		get seed() {
			return seed;
		},
		get token() {
			return token;
		},
		get refused() {
			return refused;
		},
		get idleWarning() {
			return idleWarning;
		},
		get kicked() {
			return kicked;
		},
		get unacked() {
			return unacked.length;
		},
		get doorsOpen() {
			return doorsOpen;
		},
		get arriveDelayMs() {
			return arriveDelayMs;
		},
		send(record, at, cars) {
			const wire = toWire(record);
			if (!heardHands(wire)) return;
			batch.push(wire);
			if (at) pose = at;
			if (cars) shared.stepped(cars);
			if (batch.length < RECORDS_A_MESSAGE) return;
			input(batch);
			batch = [];
		},
		carsAct: (world) => shared.act(world),
		// With the latest pose (#1607): a seat the room let go comes back where it was, not invisible until it moves.
		keepAlive() {
			// A `hello` or `enter` a lossy pipe may have dropped is said until it is answered: the room takes it once.
			if (asking && link.lossy) {
				hello();
				return;
			}
			if (kicked || refused) return;
			if (awaiting) sayEnter();
			else input([]);
		},
		suspend: () => send({ kind: 'suspend' }),
		latest: (id) => (id === you ? null : (latest.get(id) ?? null)),
		remotes(atMs) {
			const out: RemotePlayer[] = [];
			for (const entry of roster) {
				if (entry.id === you) continue;
				const drawn = entry.held ? latest.get(entry.id) : tracks.get(entry.id)?.sample(atMs);
				if (drawn) out.push({ ...entry, pose: drawn });
			}
			return out;
		},
		say: (text) => send({ kind: 'say', text }),
		get chat() {
			return chat;
		},
		get slowed() {
			return slowed;
		},
		phrase: (id) => send({ kind: 'phrase', id }),
		typing(on, nowMs) {
			const edge = typingUp.update(on, nowMs);
			if (edge !== null) send({ kind: 'typing', on: edge });
		},
		get typers() {
			return typers;
		},
		get muted() {
			return muted;
		},
		mute(id, on) {
			if (!on) {
				muted.delete(id);
				return;
			}
			if (id === you || !roster.some((r) => r.id === id)) return;
			muted.add(id);
			// Never seen again here: what they said goes from the log, and their dots.
			chat = chat.filter((line) => line.from !== id);
			typers.delete(id);
		},
		get shared() {
			return steps;
		},
		get waves() {
			return waves;
		},
		enter(to) {
			end = to;
			enter();
		},
		reenter: enter,
		hands(record) {
			// With its menu open a page steps on hands off (#3029): the room's idle clock runs on, and its warning stands.
			if (!heardHands(record)) return false;
			if (awaiting) return true;
			batch.push(record);
			if (batch.length < RECORDS_A_MESSAGE) return true;
			input(batch);
			batch = [];
			return true;
		},
		comeBack() {
			if (kicked || refused) askSeat();
		},
		letGo() {
			if (batch.length) input(batch);
			batch = [];
			send({ kind: 'suspend' });
		},
		others(players) {
			for (const { id, pose } of players) if (id !== you) heardPose(id, pose);
			for (const id of [...tracks.keys()])
				if (!players.some((p) => p.id === id)) {
					tracks.delete(id);
					latest.delete(id);
				}
		},
		get world() {
			return world;
		},
		get lobby() {
			return lobby;
		},
		onLobby(listener) {
			lobbyEars.add(listener);
			return () => lobbyEars.delete(listener);
		},
		me(now) {
			look = { ...look, ...now };
			send({ kind: 'me', ...now });
		},
		loaded() {
			levelIn = true;
			if (lobby) send({ kind: 'loaded' });
		},
		here: () => send({ kind: 'here' }),
		start: () => send({ kind: 'start' }),
		keepSeat() {
			back = true;
		},
		close() {
			if (!back) send({ kind: 'bye' });
			off();
		}
	};
}
