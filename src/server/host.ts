/**
 * The multiplayer server (#1799, spec sections 4.1 and 4.8): one Node process,
 * an HTTP listener and a `ws` server, holding one room (core/net/mp/room, the
 * same relay the tabs use) ticked at 60 Hz by its own clock. It imports core
 * and nothing from render, ui or Babylon.
 *
 * A shared world (#2434) is a room that steps one world (core/net/mp/roomWorld)
 * in place of relaying, and what the title lists (#3023). They are listed apart
 * (`GET /worlds?shared=1`): a page from before that, or one on `?mpworld=off`,
 * asks for the plain list and never sees one. Those the waves come in (#3030)
 * are listed apart again (`?shared=1&waves=1`) and are what a plain link asks
 * for since #3291: a page from before that, or one on `?mpcoop=off`, asks
 * without `waves` and is never offered one. Each is built when somebody first
 * asks for it: a city takes a few seconds, and every room waits for it.
 *
 * A world with waves begins in its lobby (#4494, core/net/mp/lobby), and only
 * when a player asks for a new one (`hello.create`): the list has the worlds
 * there are, and what could be asked for beside them (`&lobby=1`). How many
 * there may be is capped (`DEFAULT_MAX_WORLDS`). A page from before the lobby is
 * still listed something to join, so it hears there is a new version.
 *
 * At the door: an `Origin` check on upgrade, a per-address cap counted on the
 * host's forwarded header (none without one), a 4 KB payload cap, a
 * per-socket message rate cap, and a heartbeat that drops a dead socket. A bad
 * message is dropped and counted; a socket that keeps sending them is closed.
 *
 * The room protocol is core's (core/net/mp/messages `MP_VERSION`, 31 since
 * #4494), bundled in: a page refuses a relay on another version, so a bump
 * there has to redeploy this server (the relay deploy fires on `src/server`).
 */
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { stepGuardian } from '../core/guardian/guardian';
import { gunAim } from '../core/guardian/view';
import { createRoomHost, type RoomHost } from '../core/net/mp/host';
import { hostedRules } from '../core/net/mp/hostedWorld';
import type { LobbyTimes } from '../core/net/mp/lobby';
import { MP_VERSION, type RoomDown, type RoomUp } from '../core/net/mp/messages';
import { createRoom, type Room } from '../core/net/mp/room';
import { createRoomWorld, type RoomWorld } from '../core/net/mp/roomWorld';
import type { Link } from '../core/net/mp/sim';
import { isRoomUp } from '../core/net/mp/wire';
import { EMPTY_CLOSE_MS, sortWorlds, worldsToClose, type WorldOffer } from '../core/net/mp/worlds';
import * as foot from '../core/onfoot';
import type { Run, RunRules } from '../core/run';
import { TIMINGS } from '../core/timings/part';
import { addressOf, createAddressCap, PER_ADDRESS } from './address';
import { listPath } from '../core/score/board';
import { answerHttp, type WorldsList } from './http';
import { originAllowed } from './origins';
import {
	answerScores,
	createPostGate,
	createScoreBoard,
	SCORE_BODY_MOST,
	type PostGate,
	type ScoreBoard,
	type ScoreStore
} from './scores';
import { answerTimings, createTimingsBox, memoryFiles, type TimingsFiles } from './timings';

export interface MpServerOptions {
	/** 0 for a port the OS picks (tests). */
	readonly port: number;
	/** Origins allowed besides the named list. */
	readonly origins?: readonly string[];
	/** Sockets one forwarded address may hold. */
	readonly perAddress?: number;
	/** Seats in the room. */
	readonly seats?: number;
	/** Milliseconds of silence before a socket is dropped. */
	readonly heartbeatMs?: number;
	/**
	 * The room's world seed (#1753): the city every seat builds. The room's,
	 * never a page's pick (core/net/mp/room); absent, the server rolls one at start.
	 */
	readonly seed?: number;
	/** Where the high-score board is kept (#1589, src/server/scores); absent, in memory. */
	readonly scores?: ScoreStore;
	/** ...and Earth's, a list of its own at `/scores/earth` (#2906). */
	readonly earthScores?: ScoreStore;
	/** ...and Fastest runs, a list of its own at `/scores/speed` (#3750). */
	readonly speedScores?: ScoreStore;
	/** ...and those of eight waves, at `/scores/speed8` (#4358). */
	readonly speed8Scores?: ScoreStore;
	/** Where David's sessions are kept (#3864, src/server/timings); absent, in memory. */
	readonly timings?: TimingsFiles;
	/** Maximum number of concurrent rooms before answering `busy` (#2214). */
	readonly maxRooms?: number;
	/** Milliseconds an extra empty world stays open before closing (default 60 s, #2214). */
	readonly emptyCloseMs?: number;
	/** Shared worlds open at once (#2434), of those with waves (#3030) and of those without: each steps every player in it. */
	readonly maxShared?: number;
	/** Worlds with waves open at once, lobbies and games (#4494): past it nobody can ask for another. */
	readonly maxWorlds?: number;
	/** ...nor while this many play already, in all of them. */
	readonly maxPlaying?: number;
	/** How long things take in a lobby (core/net/mp/lobby): a test's. */
	readonly lobby?: Partial<LobbyTimes>;
	/** Makes a shared world's rules from its seed; `hostedRules` unless a test says. */
	readonly worldRules?: (seed: number, waves: boolean) => RunRules;
	/** How a player starts in one (core/net/mp/roomWorld): a test's. */
	readonly start?: (rules: RunRules) => Run;
	/** Milliseconds a lost shared world stays up for its pages to say so (#3032): core's unless a test says. */
	readonly lostMs?: number;
}

export interface MpServerStats {
	/** Messages dropped at the door: not JSON, or not a room message, or over the rate cap. */
	readonly dropped: number;
	/** Sockets refused on upgrade: unknown origin, or the address full. */
	readonly refused: number;
}

export interface MpServer {
	readonly port: number;
	/** The room's ticks so far. */
	readonly ticks: number;
	/** Seats taken. */
	readonly playing: number;
	readonly stats: MpServerStats;
	close(): Promise<void>;
}

/** The room's step: 60 Hz, as every room's (core/loop STEP_MS). */
const STEP_MS = 1000 / 60;
/** A late timer catches up at most this much at once. */
const CATCH_UP_MS = 250;
/** A message's most bytes (spec section 4.8): six records and a pose are well under it. */
export const PAYLOAD_MOST = 4096;
/**
 * The rate cap, a bucket per socket: a page sends 20 messages a second and a
 * keep-alive, and after the room seats it again, its unacknowledged records in
 * one burst (core/net/mp/client). A page the room let go while it loaded
 * answers every refused record with a hello until it is seated again, so a
 * page can briefly send several times its rate: the cap is a flood guard, not
 * a tight fit, and a hello it drops can strand the page (#1799).
 */
const RATE_PER_SECOND = 120;
const RATE_BURST = 600;
/** Bad messages a socket may send before it is closed. */
const BAD_MOST = 50;
/** Default room cap per server process (#2214). */
const DEFAULT_MAX_ROOMS = 32;
/**
 * Quiet shared worlds at once (`?mpcoop=off`): a full one wants most of a core
 * (`npm run budget:world`), and the relay has one, with 512 MB.
 */
const DEFAULT_MAX_SHARED = 1;
/**
 * Worlds with waves at once, in their lobby or their game (#4494). A lobby costs
 * the clock next to nothing and its city about 60 MB, so memory sets this one.
 */
const DEFAULT_MAX_WORLDS = 3;
/**
 * ...and the players in all of them past which nobody can ask for another: it is
 * they who cost the clock. Measured in the third wave, of the 16.7 ms a tick has:
 * 2 players 2.6 ms, 4 players 6.2, 8 players 13.7. So three worlds of two or three
 * fit, and a full one is let have the server to itself.
 */
const DEFAULT_MAX_PLAYING = 8;
/** What a player can ask for (#4494). Earth's co-op is not built yet (#3434). */
const OFFERS: readonly WorldOffer[] = [{ biome: 'City', create: 'city' }, { biome: 'Earth' }];

interface ManagedWorld {
	readonly id: string;
	readonly biome: string;
	readonly seats: number;
	readonly createdAt: number;
	emptySince: number | null;
	readonly room: Room;
	readonly host: RoomHost;
	/** It steps one world for everybody in it (#2434). */
	readonly shared: boolean;
	/** The Intruders come in it (#3030): listed only for a page that asks for those. */
	readonly waves: boolean;
}

export async function startMpServer(options: MpServerOptions): Promise<MpServer> {
	const seats = options.seats ?? 8;
	const heartbeatMs = options.heartbeatMs ?? 10_000;
	const maxRooms = options.maxRooms ?? DEFAULT_MAX_ROOMS;
	const worldRules =
		options.worldRules ??
		((seed: number, waves: boolean) =>
			hostedRules(seed, { core: { stepGuardian }, view: { gunAim }, foot }, waves));
	const maxShared = options.maxShared ?? DEFAULT_MAX_SHARED;
	const maxWorlds = options.maxWorlds ?? DEFAULT_MAX_WORLDS;
	const maxPlaying = options.maxPlaying ?? DEFAULT_MAX_PLAYING;
	const emptyCloseMs = options.emptyCloseMs ?? EMPTY_CLOSE_MS;
	const allowed = (origin: string | undefined) => originAllowed(origin, options.origins ?? []);
	const cap = createAddressCap(options.perAddress ?? PER_ADDRESS);
	const stats = { dropped: 0, refused: 0 };
	const sockets = new Set<WebSocket>();

	let nextWorldSeq = 1;
	/** The next shared world's number, of the quiet ones and of those with waves (#3030). */
	const nextSharedSeq = { quiet: 1, waves: 1 };
	const managed = new Map<string, ManagedWorld>();

	/** Those anybody can still play in: one that is lost (#3032) is on its way out. */
	const sharedWorlds = (waves: boolean) =>
		[...managed.values()].filter((w) => w.shared && w.waves === waves && !w.room.lost);
	/** The world of its kind the next join would open: but one with waves (#4494), its name is on the list before it is there. */
	const nextShared = (waves: boolean) =>
		waves ? `coop-${nextSharedSeq.waves}` : `shared-${nextSharedSeq.quiet}`;
	const nextRelay = () => `world-${nextWorldSeq}`;
	/** As many worlds with waves as the server can carry, or as many players in them. */
	const capped = () => {
		const open = [...managed.values()].filter((w) => w.waves);
		const playing = open.reduce((sum, w) => sum + w.room.roster.length, 0);
		return open.length >= maxWorlds || playing >= maxPlaying;
	};
	const openWorld = (now: number, shared = false, waves = false): ManagedWorld | null => {
		if (managed.size >= maxRooms) return null;
		if (waves ? capped() : shared && sharedWorlds(false).length >= maxShared) return null;
		const id = shared ? nextShared(waves) : nextRelay();
		const seq = shared ? nextSharedSeq[waves ? 'waves' : 'quiet']++ : nextWorldSeq++;
		// First world uses options.seed if pinned (#1753); subsequent worlds roll their own.
		const seed =
			seq === 1 && options.seed !== undefined ? options.seed : Math.floor(Math.random() * 1e6);
		/** Makes the world, and after a game the next one in the same city: built once, it holds nobody up again. */
		let make: (() => RoomWorld) | undefined;
		try {
			if (shared) {
				const { start } = options;
				const rules = worldRules(seed, waves);
				make = () => createRoomWorld({ rules, ...(start && { start }) });
			}
		} catch (error) {
			console.error(`${id} could not be built`, error);
			return null;
		}
		const { lostMs } = options;
		const room = createRoom({
			id,
			seats,
			seed,
			token: randomUUID,
			...(make && { world: make() }),
			...(make &&
				waves && { lobby: { again: make, ...(options.lobby && { times: options.lobby }) } }),
			...(lostMs !== undefined && { lostTicks: Math.round(lostMs / STEP_MS) })
		});
		const host = createRoomHost(room);
		const entry: ManagedWorld = {
			id,
			biome: 'City',
			seats,
			createdAt: now,
			emptySince: now,
			room,
			host,
			shared,
			waves
		};
		managed.set(id, entry);
		return entry;
	};

	/** Which world each socket that asked for one is in. */
	const peers = new WeakMap<WebSocket, ManagedWorld>();
	/**
	 * World `w` is over, and so is every socket still on it (#3023): a player away
	 * too long keeps theirs, and would come back into a room nothing steps. The
	 * page starts over at the title when its socket closes.
	 */
	const endWorld = (w: ManagedWorld, code: number, why: string) => {
		managed.delete(w.id);
		for (const ws of sockets) if (peers.get(ws) === w) ws.close(code, why);
	};

	const reconcile = (now: number = Date.now()) => {
		for (const w of managed.values()) {
			if (w.room.roster.length) w.emptySince = null;
			else w.emptySince ??= now;
			// Everybody in it is down (#3032): their pages have said so, and go back to the title.
			if (w.room.ended) endWorld(w, 1000, 'the world was lost');
		}
		const idle = [...managed.values()].map(({ id, emptySince, room }) => ({
			id,
			emptySince,
			seated: room.roster.length
		}));
		for (const id of worldsToClose(idle, now, emptyCloseMs))
			endWorld(managed.get(id)!, 1001, 'the world closed');
	};

	/** `lobbies`: the page asking knows of them (#4494). */
	const worlds = (shared = false, waves = false, lobbies = false): WorldsList => {
		const listed = shared ? sharedWorlds(waves) : [...managed.values()].filter((w) => !w.shared);
		const raw = listed.map((w) => {
			const roster = w.room.roster;
			return {
				id: w.id,
				biome: w.biome,
				wave: w.room.wave,
				playing: roster.length,
				seats: w.seats,
				taken: roster.map((r) => r.colour),
				held: w.room.dropped,
				createdAt: w.createdAt,
				lobby: w.room.lobby !== null
			};
		});
		const full = raw.every((w) => w.playing >= w.seats);
		const offers = waves && lobbies ? OFFERS : null;
		// With none to join, the next one is listed as if it were there: any but a world with waves opens on
		// the join. Of those it is for a page from before the lobby, whose join hears of the new version.
		if (!offers && full && (!shared || waves || raw.length < maxShared))
			raw.push({
				id: shared ? nextShared(waves) : nextRelay(),
				biome: 'City',
				wave: 1,
				playing: 0,
				seats,
				taken: [],
				held: [],
				createdAt: Date.now(),
				lobby: false
			});
		const sorted = sortWorlds(raw).map(
			({ id, biome, wave, playing, seats: s, taken, held, lobby }) => ({
				id,
				biome,
				wave,
				playing,
				seats: s,
				taken,
				...(held.length > 0 ? { held } : {}),
				...(lobby ? { lobby } : {})
			})
		);
		const playing = sorted.reduce((sum, w) => sum + w.playing, 0);
		return { worlds: sorted, playing, ...(offers && { offers }) };
	};

	const scores = createScoreBoard({ ...(options.scores && { store: options.scores }) });
	const earthScores = createScoreBoard({
		list: 'earth',
		...(options.earthScores && { store: options.earthScores })
	});
	const speedScores = createScoreBoard({
		list: 'speed',
		...(options.speedScores && { store: options.speedScores })
	});
	const speed8Scores = createScoreBoard({
		list: 'speed8',
		...(options.speed8Scores && { store: options.speed8Scores })
	});
	// Each board keeps its own post gate so a finished run can submit once to Earth and Fastest runs together (#3750).
	const boards = new Map(
		[scores, earthScores, speedScores, speed8Scores].map((board) => [
			`/scores${listPath(board.list)}`,
			{ board, gate: createPostGate() }
		])
	);
	const timings = createTimingsBox(options.timings ?? memoryFiles());
	const timingsGate = createPostGate();

	const http = createServer((req, res) => {
		const [path = '/', query = ''] = (req.url ?? '/').split('?');
		const route = boards.get(path);
		if (route) return void scoresRoute(req, res, route.board, route.gate);
		const asked = new URLSearchParams(query);
		if (path === '/timings') return void timingsRoute(req, res, asked.get('day'));
		const answer = answerHttp(
			{
				method: req.method ?? 'GET',
				path,
				origin: req.headers.origin
			},
			worlds(asked.get('shared') === '1', asked.get('waves') === '1', asked.get('lobby') === '1'),
			allowed
		);
		res.writeHead(answer.status, answer.headers).end(answer.body);
	});

	/** Reads a request's body up to `most` bytes, then hands it on: past it, drained, never kept, and refused by its size alone. */
	function withBody(
		req: IncomingMessage,
		res: ServerResponse,
		most: number,
		then: (body: string) => void
	) {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on('data', (chunk: Buffer) => {
			size += chunk.length;
			if (size <= most) chunks.push(chunk);
		});
		req.on('error', () => res.destroy());
		req.on('end', () =>
			then(size > most ? 'x'.repeat(most + 1) : Buffer.concat(chunks).toString('utf8'))
		);
	}

	/** `/scores` (#1589), Earth's (#2906), or either Fastest runs (#3750, #4358). */
	function scoresRoute(
		req: IncomingMessage,
		res: ServerResponse,
		board: ScoreBoard,
		gate: PostGate
	) {
		withBody(req, res, SCORE_BODY_MOST, (body) => {
			const answer = answerScores(
				{
					method: req.method ?? 'GET',
					origin: req.headers.origin,
					address: addressOf(req.headers),
					body,
					now: Date.now()
				},
				board,
				allowed,
				gate
			);
			res.writeHead(answer.status, answer.headers).end(answer.body);
		});
	}

	/** `/timings` (#3864): answered when the files are, while the rooms tick on. */
	function timingsRoute(req: IncomingMessage, res: ServerResponse, day: string | null) {
		withBody(req, res, TIMINGS.bytes, (body) => {
			void answerTimings(
				{
					method: req.method ?? 'GET',
					origin: req.headers.origin,
					address: addressOf(req.headers),
					body,
					day,
					now: Date.now()
				},
				timings,
				allowed,
				timingsGate
			).then((answer) => res.writeHead(answer.status, answer.headers).end(answer.body));
		});
	}

	const wss = new WebSocketServer({ noServer: true, maxPayload: PAYLOAD_MOST });
	const refuse = (socket: Duplex, status: string) => {
		stats.refused++;
		socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
	};
	http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
		// A client may reset the connection at any moment: never let that throw out of the process.
		socket.on('error', () => socket.destroy());
		if (!allowed(req.headers.origin)) return refuse(socket, '403 Forbidden');
		const address = addressOf(req.headers);
		if (!cap.admit(address)) return refuse(socket, '429 Too Many Requests');
		// The place is the raw socket's: given back when it closes, whether the handshake took or not.
		socket.once('close', () => cap.release(address));
		wss.handleUpgrade(req, socket, head, welcome);
	});

	/** One socket as a room link: JSON in, checked at the door, rate-capped; JSON out. */
	function welcome(ws: WebSocket) {
		sockets.add(ws);
		const listeners = new Set<(m: RoomUp) => void>();
		const closers = new Set<() => void>();
		let open = true;
		let attached: ManagedWorld | null = null;
		let tokens = RATE_BURST;
		let filled = performance.now();
		let bad = 0;
		let heard = performance.now();
		const drop = () => {
			stats.dropped++;
			if (++bad > BAD_MOST) ws.close(1008, 'too many bad messages');
		};
		const sendDown = (message: RoomDown) => {
			if (open && ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
		};
		const link: Link<RoomDown, RoomUp> & { heard(): number } = {
			send: sendDown,
			onMessage(listener) {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
			onClose: (listener) => closers.add(listener),
			close: () => ws.close(),
			get open() {
				return open;
			},
			heard: () => heard
		};
		ws.on('pong', () => (heard = performance.now()));
		ws.on('message', (data, binary) => {
			heard = performance.now();
			const now = performance.now();
			tokens = Math.min(RATE_BURST, tokens + ((now - filled) / 1000) * RATE_PER_SECOND);
			filled = now;
			// Over the rate: dropped and counted, but not a bad message (a slow page's catch-up is not an attack).
			if (tokens < 1) return void stats.dropped++;
			tokens--;
			if (binary) return drop();
			let message: unknown;
			try {
				message = JSON.parse(String(data));
			} catch {
				return drop();
			}
			if (!isRoomUp(message)) return drop();
			// Ping is answered directly without taking a seat (#2214).
			if (message.kind === 'ping') {
				sendDown({ kind: 'pong', t: message.t });
				return;
			}
			// Route the socket to a room on its first hello (#2214).
			if (!attached && message.kind === 'hello') {
				// Before any world is looked for: an old page's may not be there, and it is to reload (#4494).
				if (message.v !== MP_VERSION) return sendDown({ kind: 'refused', why: 'version' });
				let target: ManagedWorld | undefined;
				if (message.create !== undefined) {
					const cap = capped();
					target = openWorld(Date.now(), true, true) ?? undefined;
					if (!target) return sendDown({ kind: 'refused', why: cap ? 'cap' : 'busy' });
				} else if (message.world !== undefined) {
					const named = managed.get(message.world);
					target = named?.room.lost ? undefined : named;
					const quiet = message.world === nextShared(false);
					const wanted = quiet || message.world === nextRelay();
					if (!target && wanted) target = openWorld(Date.now(), quiet) ?? undefined;
					if (!target) {
						sendDown({ kind: 'refused', why: wanted ? 'busy' : 'gone' });
						return;
					}
				} else {
					const sorted = sortWorlds(
						[...managed.values()]
							.filter((w) => !w.shared)
							.map((w) => ({
								id: w.id,
								wave: w.room.wave,
								playing: w.room.roster.length,
								createdAt: w.createdAt,
								w
							}))
					);
					target = sorted.find((x) => x.playing < x.w.seats)?.w;
					if (!target) {
						const opened = openWorld(Date.now());
						if (!opened) {
							sendDown({ kind: 'refused', why: 'busy' });
							return;
						}
						target = opened;
					}
				}
				attached = target;
				target.host.connect(link);
				peers.set(ws, target);
			}
			const heardOf = message;
			const hear = () => {
				for (const l of listeners) l(heardOf);
			};
			if (attached) safely(attached, hear);
			else hear();
			if (message.kind === 'hello' || message.kind === 'bye') reconcile(Date.now());
		});
		ws.on('close', () => {
			open = false;
			sockets.delete(ws);
			for (const c of closers) c();
			if (attached) reconcile(Date.now());
		});
		ws.on('error', () => ws.terminate());
		beats.set(ws, link.heard);
	}

	/** `act` on world `w`. One that throws ends that world alone, never the process every other room is in. */
	function safely(w: ManagedWorld, act: () => void) {
		try {
			act();
		} catch (error) {
			console.error(`${w.id} stopped`, error);
			endWorld(w, 1011, 'the world stopped');
		}
	}

	// The heartbeat: a ping each half beat; a socket silent for a whole beat is dropped.
	const beats = new WeakMap<WebSocket, () => number>();
	const heartbeat = setInterval(() => {
		const now = performance.now();
		for (const ws of sockets) {
			if (now - (beats.get(ws)?.() ?? now) > heartbeatMs) ws.terminate();
			else ws.ping();
		}
	}, heartbeatMs / 2);

	// The rooms' own clock, through an accumulator so a late timer catches up (spec section 4.3).
	let last = performance.now();
	let carry = 0;
	let totalTicks = 0;
	let lastReconcile = Date.now();
	const clock = setInterval(() => {
		const now = performance.now();
		carry = Math.min(carry + now - last, CATCH_UP_MS);
		last = now;
		for (; carry >= STEP_MS; carry -= STEP_MS) {
			totalTicks++;
			for (const w of managed.values()) safely(w, () => w.host.tick());
		}
		const wallNow = Date.now();
		if (wallNow - lastReconcile >= Math.min(1000, Math.max(20, emptyCloseMs / 2))) {
			lastReconcile = wallNow;
			reconcile(wallNow);
		}
	}, STEP_MS);

	await new Promise<void>((done) => http.listen(options.port, done));
	return {
		port: (http.address() as AddressInfo).port,
		get ticks() {
			return totalTicks;
		},
		get playing() {
			let sum = 0;
			for (const w of managed.values()) sum += w.room.roster.filter((r) => !r.held).length;
			return sum;
		},
		stats,
		close: () =>
			new Promise<void>((done) => {
				clearInterval(clock);
				clearInterval(heartbeat);
				for (const ws of sockets) ws.terminate();
				wss.close();
				http.closeAllConnections();
				http.close(() => done());
			})
	};
}
