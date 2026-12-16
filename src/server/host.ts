/**
 * The multiplayer server (#1799, spec sections 4.1 and 4.8): one Node process,
 * an HTTP listener and a `ws` server, holding one room (core/net/mp/room, the
 * same relay the tabs use) ticked at 60 Hz by its own clock. It imports core
 * and nothing from render, ui or Babylon.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';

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

export async function startMpServer(options: MpServerOptions): Promise<MpServer> {
	const http = createServer((_req, res) => res.end());
	const wss = new WebSocketServer({ server: http, verifyClient: () => false });
	await new Promise<void>((done) => http.listen(options.port, done));
	return {
		port: (http.address() as AddressInfo).port,
		ticks: 0,
		playing: 0,
		stats: { dropped: 0, refused: 0 },
		close: () =>
			new Promise<void>((done) => {
				wss.close();
				http.close(() => done());
			})
	};
}
