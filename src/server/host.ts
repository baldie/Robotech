/**
 * The multiplayer server (#1799, spec sections 4.1 and 4.8): one Node process,
 * an HTTP listener and a `ws` server, holding one room (core/net/mp/room, the
 * same relay the tabs use) ticked at 60 Hz by its own clock. It imports core
 * and nothing from render, ui or Babylon.
 *
 * At the door: an `Origin` check on upgrade, a per-address cap counted on the
 * host's forwarded header (none without one), a 4 KB payload cap, a
 * per-socket message rate cap, and a heartbeat that drops a dead socket. A bad
 * message is dropped and counted; a socket that keeps sending them is closed.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { createRoomHost } from '../core/net/mp/host';
import type { RoomDown, RoomUp } from '../core/net/mp/messages';
import { createRoom } from '../core/net/mp/room';
import type { Link } from '../core/net/mp/sim';
import { isRoomUp } from '../core/net/mp/wire';
import { addressOf, createAddressCap, PER_ADDRESS } from './address';
import { answerHttp, type WorldsList } from './http';
import { originAllowed } from './origins';
import {
	answerScores,
	createPostGate,
	createScoreBoard,
	SCORE_BODY_MOST,
	type ScoreStore
} from './scores';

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
/** The one world of phase 1b. */
const WORLD_ID = 'world-1';

export async function startMpServer(options: MpServerOptions): Promise<MpServer> {
	const seats = options.seats ?? 8;
	const heartbeatMs = options.heartbeatMs ?? 10_000;
	const allowed = (origin: string | undefined) => originAllowed(origin, options.origins ?? []);
	const cap = createAddressCap(options.perAddress ?? PER_ADDRESS);
	// One city for the room's life (#1753), in the range a page rolls its own (main.ts, pickCitySeed).
	const seed = options.seed ?? Math.floor(Math.random() * 1e6);
	const room = createRoom({ seats, seed });
	const host = createRoomHost(room);
	const stats = { dropped: 0, refused: 0 };
	const sockets = new Set<WebSocket>();

	const worlds = (): WorldsList => {
		const roster = room.roster;
		const playing = roster.length;
		const taken = roster.map((r) => r.colour);
		return {
			worlds: [{ id: WORLD_ID, biome: 'City', wave: 1, playing, seats, taken }],
			playing
		};
	};

	const scores = createScoreBoard({ ...(options.scores && { store: options.scores }) });
	const gate = createPostGate();

	const http = createServer((req, res) => {
		const path = (req.url ?? '/').split('?')[0]!;
		if (path === '/scores') return void scoresRoute(req, res);
		const answer = answerHttp(
			{
				method: req.method ?? 'GET',
				path,
				origin: req.headers.origin
			},
			worlds(),
			allowed
		);
		res.writeHead(answer.status, answer.headers).end(answer.body);
	});

	/** `/scores` (#1589): the body read up to its cap (past it, drained and refused), then answered. */
	function scoresRoute(req: IncomingMessage, res: ServerResponse) {
		const chunks: Buffer[] = [];
		let size = 0;
		req.on('data', (chunk: Buffer) => {
			size += chunk.length;
			if (size <= SCORE_BODY_MOST) chunks.push(chunk);
		});
		req.on('error', () => res.destroy());
		req.on('end', () => {
			// Past the cap, a body the answer refuses by its size alone; the rest is never kept.
			const body =
				size > SCORE_BODY_MOST
					? 'x'.repeat(SCORE_BODY_MOST + 1)
					: Buffer.concat(chunks).toString('utf8');
			const answer = answerScores(
				{
					method: req.method ?? 'GET',
					origin: req.headers.origin,
					address: addressOf(req.headers),
					body,
					now: Date.now()
				},
				scores,
				allowed,
				gate
			);
			res.writeHead(answer.status, answer.headers).end(answer.body);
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
		let tokens = RATE_BURST;
		let filled = performance.now();
		let bad = 0;
		let heard = performance.now();
		const drop = () => {
			stats.dropped++;
			if (++bad > BAD_MOST) ws.close(1008, 'too many bad messages');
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
			for (const l of listeners) l(message);
		});
		const link: Link<RoomDown, RoomUp> & { heard(): number } = {
			send(message) {
				if (open && ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
			},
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
		ws.on('close', () => {
			open = false;
			sockets.delete(ws);
			for (const c of closers) c();
		});
		ws.on('error', () => ws.terminate());
		beats.set(ws, link.heard);
		host.connect(link);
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

	// The room's own clock, through an accumulator so a late timer catches up (spec section 4.3).
	let last = performance.now();
	let carry = 0;
	const clock = setInterval(() => {
		const now = performance.now();
		carry = Math.min(carry + now - last, CATCH_UP_MS);
		last = now;
		for (; carry >= STEP_MS; carry -= STEP_MS) host.tick();
	}, STEP_MS);

	await new Promise<void>((done) => http.listen(options.port, done));
	return {
		port: (http.address() as AddressInfo).port,
		get ticks() {
			return room.ticks;
		},
		get playing() {
			return room.roster.length;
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
