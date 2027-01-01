// The multiplayer server's tests (#1799, spec section 10 "Phase 1b", written
// first). The policy (origins, whose address, HTTP) is tested as pure
// functions; the host itself with real `ws` sockets on a port the OS picks.
import { request } from 'node:http';
import { connect } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { walked, walking, wireBytes } from '../core/net/mp/bytes';
import { CARS_UP } from '../core/net/mp/cars';
import { createMpClient } from '../core/net/mp/client';
import { MP_VERSION, type RoomDown, type RoomUp } from '../core/net/mp/messages';
import type { Run, RunRules } from '../core/run';
import { PLAIN_SCREEN } from '../core/net/mp/roomSight';
import { flight, record } from '../core/net/mp/script.checks';
import { OPEN_AIR } from '../core/net/predict.checks';
import { socketLink, type SocketLike } from '../core/net/mp/socketLink';
import { isRoomDown, isRoomUp, RECORDS_MAX, toWire } from '../core/net/mp/wire';
import { gunner, SMALL } from '../core/net/mp/coop.checks';
import { pickMpCoop, pickMpWorld } from '../core/net/mpWorld';
import { fetchWorlds } from '../core/net/mp/worlds';
import { addressOf, createAddressCap, FORWARDED_HEADER } from './address';
import { PAYLOAD_MOST, startMpServer, type MpServer, type MpServerOptions } from './host';
import { answerHttp, type WorldsList } from './http';
import { ALLOWED_ORIGINS, originAllowed } from './origins';

const GAME = 'http://localhost:5173';
const hello = (name = 'Rick', v = MP_VERSION): RoomUp => ({ kind: 'hello', v, name });

describe('allowed origins (#1799, spec section 4.8)', () => {
	it("the game's domain, its Vercel deployments and localhost on 5173, 4173 and 4180 only", () => {
		for (const o of [
			'https://robocross.vercel.app',
			'https://robotech.baldie.ai',
			'https://robotech-git-main-david-baldie-s-projects.vercel.app',
			'https://robotech-abc123xyz-david-baldie-s-projects.vercel.app',
			'http://localhost:5173',
			'http://localhost:4173',
			'http://localhost:4180'
		])
			expect(originAllowed(o), o).toBe(true);
		for (const o of [
			undefined,
			'',
			'null',
			'http://localhost:3000',
			'https://evil.example',
			'https://robotech.baldie.ai.evil.example',
			'https://robotech-abc-someone-else.vercel.app',
			'http://robotech.baldie.ai',
			'http://robocross.vercel.app',
			'https://robocross.vercel.app.evil.example',
			'https://robocross-evil.vercel.app',
			'https://evil-robocross.vercel.app'
		])
			expect(originAllowed(o), String(o)).toBe(false);
		expect(ALLOWED_ORIGINS).toContain('https://robocross.vercel.app');
		expect(ALLOWED_ORIGINS).toContain('https://robotech.baldie.ai');
	});

	it('an origin named by the host (a machine on the same network) is allowed too', () => {
		expect(originAllowed('http://192.168.1.5:5173')).toBe(false);
		expect(originAllowed('http://192.168.1.5:5173', ['http://192.168.1.5:5173'])).toBe(true);
	});
});

describe('whose address (#1799, spec section 4.8)', () => {
	it("is the forwarded header's last hop, and null with no header", () => {
		expect(addressOf({ [FORWARDED_HEADER]: '9.9.9.9, 1.2.3.4' })).toBe('1.2.3.4');
		expect(addressOf({ [FORWARDED_HEADER]: ' 1.2.3.4 ' })).toBe('1.2.3.4');
		expect(addressOf({ [FORWARDED_HEADER]: ['5.5.5.5', '9.9.9.9, 6.6.6.6'] })).toBe('6.6.6.6');
		expect(addressOf({})).toBeNull();
		expect(addressOf({ [FORWARDED_HEADER]: '' })).toBeNull();
	});

	it('addresses are counted apart, a null address is never capped, and a release frees a place', () => {
		const cap = createAddressCap(2);
		expect([cap.admit('a'), cap.admit('a'), cap.admit('a')]).toEqual([true, true, false]);
		expect(cap.admit('b')).toBe(true);
		expect(Array.from({ length: 20 }, () => cap.admit(null)).every(Boolean)).toBe(true);
		cap.release('a');
		expect(cap.admit('a')).toBe(true);
		expect(cap.admit('a')).toBe(false);
	});
});

describe('HTTP (#1799, spec section 4.8)', () => {
	const worlds: WorldsList = { worlds: [{ id: 'world-1', playing: 2, seats: 8 }], playing: 2 };
	const allowed = (o: string | undefined) => originAllowed(o);

	it('GET /worlds lists the worlds and the total playing, with CORS for the game only', () => {
		const a = answerHttp({ method: 'GET', path: '/worlds', origin: GAME }, worlds, allowed);
		expect(a.status).toBe(200);
		expect(a.headers['access-control-allow-origin']).toBe(GAME);
		expect(a.headers['content-type']).toMatch(/^application\/json/);
		expect(JSON.parse(a.body)).toEqual(worlds);
	});

	it('GET /worlds refuses an unknown origin, or none, and says nothing of the worlds', () => {
		for (const origin of ['https://evil.example', undefined]) {
			const a = answerHttp({ method: 'GET', path: '/worlds', origin }, worlds, allowed);
			expect(a.status).toBe(403);
			expect(a.body).not.toContain('world-1');
			expect(a.headers['access-control-allow-origin']).toBeUndefined();
		}
	});

	it("GET /health is the host's, with or without an origin; a preflight is answered; anything else is 404", () => {
		expect(
			answerHttp({ method: 'GET', path: '/health', origin: undefined }, worlds, allowed)
		).toMatchObject({ status: 200, body: 'ok' });
		const pre = answerHttp({ method: 'OPTIONS', path: '/worlds', origin: GAME }, worlds, allowed);
		expect(pre.status).toBe(204);
		expect(pre.headers['access-control-allow-origin']).toBe(GAME);
		expect(answerHttp({ method: 'GET', path: '/nope', origin: GAME }, worlds, allowed).status).toBe(
			404
		);
		expect(
			answerHttp({ method: 'POST', path: '/worlds', origin: GAME }, worlds, allowed).status
		).toBe(405);
	});
});

// The real sockets. Every wait is bounded and resolves to what it saw, so a
// missing reply fails on its assertion, never on a timeout.
interface Dialed {
	readonly ws: WebSocket;
	readonly opened: boolean;
	readonly heard: RoomDown[];
	readonly raw: string[];
	send(m: unknown): void;
}

const servers: MpServer[] = [];
const sockets: WebSocket[] = [];
afterEach(async () => {
	for (const s of sockets.splice(0)) s.terminate();
	for (const s of servers.splice(0)) await s.close();
});

async function serve(options: Partial<MpServerOptions> = {}): Promise<MpServer> {
	const server = await startMpServer({ port: 0, ...options });
	servers.push(server);
	return server;
}

function dial(
	port: number,
	origin: string | null = GAME,
	headers: Record<string, string> = {}
): Promise<Dialed> {
	const ws = new WebSocket(`ws://127.0.0.1:${port}`, { ...(origin && { origin }), headers });
	sockets.push(ws);
	const heard: RoomDown[] = [];
	const raw: string[] = [];
	ws.on('message', (data) => {
		const text = String(data);
		raw.push(text);
		try {
			heard.push(JSON.parse(text) as RoomDown);
		} catch {
			// The test reads `raw` for anything that is not JSON.
		}
	});
	return new Promise((done) => {
		const finish = (opened: boolean) =>
			done({
				ws,
				opened,
				heard,
				raw,
				send: (m) =>
					ws.readyState === ws.OPEN && ws.send(typeof m === 'string' ? m : JSON.stringify(m))
			});
		const timer = setTimeout(() => finish(false), 1000);
		ws.on('open', () => (clearTimeout(timer), finish(true)));
		ws.on('error', () => (clearTimeout(timer), finish(false)));
		ws.on('unexpected-response', () => (clearTimeout(timer), finish(false)));
	});
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The first message `find` accepts, waiting up to `ms`; null if none came. */
async function waitFor<T>(find: () => T | undefined | null | false, ms = 1000): Promise<T | null> {
	const end = Date.now() + ms;
	for (;;) {
		const hit = find();
		if (hit) return hit;
		if (Date.now() > end) return null;
		await new Promise((r) => setTimeout(r, 10));
	}
}

const kindOf = (d: Dialed, kind: RoomDown['kind']) => () => d.heard.find((m) => m.kind === kind);
const lastRoster = (d: Dialed) => () =>
	[...d.heard]
		.reverse()
		.find(
			(m): m is Extract<RoomDown, { kind: 'roster' | 'welcome' }> =>
				m.kind === 'roster' || m.kind === 'welcome'
		);

function getWorlds(
	port: number,
	origin: string | null
): Promise<{ status: number; body: string; cors: string | undefined }> {
	return new Promise((done) => {
		const req = request(
			{ host: '127.0.0.1', port, path: '/worlds', headers: origin ? { origin } : {} },
			(res) => {
				let body = '';
				res.on('data', (c) => (body += String(c)));
				res.on('end', () =>
					done({
						status: res.statusCode ?? 0,
						body,
						cors: res.headers['access-control-allow-origin'] as string | undefined
					})
				);
			}
		);
		req.on('error', () => done({ status: 0, body: '', cors: undefined }));
		req.end();
	});
}

describe('the server, over real sockets (#1799, spec section 10)', () => {
	it('hello is answered with welcome: a seat and the roster', async () => {
		const server = await serve();
		const a = await dial(server.port);
		expect(a.opened).toBe(true);
		a.send(hello('Rick'));
		const welcome = await waitFor(kindOf(a, 'welcome'));
		expect(welcome).toMatchObject({
			kind: 'welcome',
			v: MP_VERSION,
			you: 1,
			roster: [{ id: 1, name: 'Rick' }]
		});
		expect(server.playing).toBe(1);
	});

	it('a second client joins and both get the roster', async () => {
		const server = await serve();
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send(hello('Rick'));
		await waitFor(kindOf(a, 'welcome'));
		b.send(hello('Lisa'));
		const names = (d: Dialed) => async () => {
			const r = await waitFor(() => {
				const m = lastRoster(d)();
				return m && m.roster.length === 2 && m;
			});
			return r?.roster.map((e) => e.name) ?? null;
		};
		expect(await names(a)()).toEqual(['Rick', 'Lisa']);
		expect(await names(b)()).toEqual(['Rick', 'Lisa']);
	});

	it('a client leaves and the other is told', async () => {
		const server = await serve();
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send(hello('Rick'));
		await waitFor(kindOf(a, 'welcome'));
		b.send(hello('Lisa'));
		await waitFor(kindOf(b, 'welcome'));
		b.send({ kind: 'bye' });
		b.ws.close();
		const after = await waitFor(() => {
			const m = lastRoster(a)();
			return m && m.kind === 'roster' && m.roster.length === 1 && m;
		});
		expect(after?.roster.map((e) => e.name)).toEqual(['Rick']);
		expect(await waitFor(() => server.playing === 1)).toBe(true);
	});

	it('a version mismatch is refused', async () => {
		const server = await serve();
		const a = await dial(server.port);
		a.send(hello('Rick', MP_VERSION - 1));
		expect(await waitFor(kindOf(a, 'refused'))).toEqual({ kind: 'refused', why: 'version' });
		expect(server.playing).toBe(0);
	});

	it('a malformed message is dropped and the room keeps ticking', async () => {
		const server = await serve();
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send(hello('Rick'));
		b.send(hello('Lisa'));
		await waitFor(kindOf(b, 'welcome'));
		a.send('not json {');
		a.send({ kind: 'input', records: 'lots', pose: null });
		a.send({ kind: 'launch-the-missiles' });
		expect(await waitFor(() => server.stats.dropped >= 3)).toBe(true);
		const ticks = server.ticks;
		const snaps = b.heard.filter((m) => m.kind === 'snap').length;
		expect(
			await waitFor(
				() => server.ticks > ticks + 6 && b.heard.filter((m) => m.kind === 'snap').length > snaps
			)
		).toBe(true);
		expect(a.ws.readyState).toBe(WebSocket.OPEN);
		expect(server.playing).toBe(2);
	});

	it('an unknown Origin is refused by the socket', async () => {
		const server = await serve();
		expect((await dial(server.port, 'https://evil.example')).opened).toBe(false);
		expect((await dial(server.port, null)).opened).toBe(false);
		expect(server.stats.refused).toBe(2);
		expect((await dial(server.port, GAME)).opened).toBe(true);
	});

	it('an unknown Origin is refused by GET /worlds; the game gets the list', async () => {
		const server = await serve();
		const evil = await getWorlds(server.port, 'https://evil.example');
		expect(evil.status).toBe(403);
		expect(evil.cors).toBeUndefined();
		const ours = await getWorlds(server.port, GAME);
		expect(ours.status).toBe(200);
		expect(ours.cors).toBe(GAME);
		expect(JSON.parse(ours.body)).toEqual({
			worlds: [{ id: 'world-1', biome: 'City', wave: 1, playing: 0, seats: 8, taken: [] }],
			playing: 0
		});
	});

	it('the Robocross address and the old one both open a socket and read the worlds (#2767)', async () => {
		const server = await serve();
		for (const origin of ['https://robocross.vercel.app', 'https://robotech.baldie.ai']) {
			expect((await dial(server.port, origin)).opened, origin).toBe(true);
			const worlds = await getWorlds(server.port, origin);
			expect(worlds.status, origin).toBe(200);
			expect(worlds.cors).toBe(origin);
		}
	});

	it('sockets with different forwarded addresses are counted apart', async () => {
		const server = await serve({ perAddress: 2 });
		const from = (ip: string) => dial(server.port, GAME, { [FORWARDED_HEADER]: `10.0.0.1, ${ip}` });
		expect((await from('1.1.1.1')).opened).toBe(true);
		expect((await from('1.1.1.1')).opened).toBe(true);
		expect((await from('1.1.1.1')).opened).toBe(false);
		expect((await from('2.2.2.2')).opened).toBe(true);
	});

	it('with no forwarded header nobody is capped by address', async () => {
		const server = await serve({ perAddress: 2 });
		const opened = [];
		for (let i = 0; i < 4; i++) opened.push((await dial(server.port)).opened);
		expect(opened).toEqual([true, true, true, true]);
	});

	it('a socket that closes gives its address its place back', async () => {
		const server = await serve({ perAddress: 1 });
		const headers = { [FORWARDED_HEADER]: '3.3.3.3' };
		const first = await dial(server.port, GAME, headers);
		expect(first.opened).toBe(true);
		first.ws.close();
		await sleep(100);
		expect((await dial(server.port, GAME, headers)).opened).toBe(true);
	});

	it("every seat is welcomed with the room's one world seed, the server's, never a page's offer (#1753)", async () => {
		const server = await serve({ seed: 4242 });
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send({ ...hello('Rick'), seed: 7 });
		const first = await waitFor(kindOf(a, 'welcome'));
		b.send({ ...hello('Lisa'), seed: 9 });
		const second = await waitFor(kindOf(b, 'welcome'));
		expect(first).toMatchObject({ kind: 'welcome', seed: 4242 });
		expect(second).toMatchObject({ kind: 'welcome', seed: 4242 });
	});

	it('a server given no seed rolls one: pages that offer none still build one city (#1753)', async () => {
		const server = await serve();
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send(hello('Rick'));
		const first = await waitFor(kindOf(a, 'welcome'));
		b.send(hello('Lisa'));
		const second = await waitFor(kindOf(b, 'welcome'));
		const seedOf = (m: RoomDown | null) => (m?.kind === 'welcome' ? m.seed : undefined);
		expect(Number.isInteger(seedOf(first))).toBe(true);
		expect(seedOf(second)).toBe(seedOf(first));
	});

	it('a client that resets the connection while it is refused does not bring the server down', async () => {
		const server = await serve();
		for (let i = 0; i < 20; i++) {
			const raw = connect(server.port, '127.0.0.1');
			raw.on('error', () => {});
			await new Promise<void>((done) => raw.once('connect', () => done()));
			raw.write(
				`GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: https://evil.example\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`
			);
			raw.resetAndDestroy();
		}
		await sleep(100);
		expect((await dial(server.port)).opened).toBe(true);
	});

	it('a handshake that fails gives its address its place back', async () => {
		const server = await serve({ perAddress: 1 });
		const ip = '4.4.4.4';
		for (let i = 0; i < 3; i++) {
			const raw = connect(server.port, '127.0.0.1');
			raw.on('error', () => {});
			raw.write(
				`GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nOrigin: ${GAME}\r\n${FORWARDED_HEADER}: ${ip}\r\nSec-WebSocket-Version: 13\r\n\r\n`
			);
			await Promise.race([new Promise((done) => raw.once('close', done)), sleep(1000)]);
			raw.destroy();
		}
		expect((await dial(server.port, GAME, { [FORWARDED_HEADER]: ip })).opened).toBe(true);
	});

	it("a real ws round trip on an ephemeral port: two pages' clients see each other's pose", async () => {
		const server = await serve();
		expect(server.port).toBeGreaterThan(0);
		const page = (name: string) => {
			const ws = new WebSocket(`ws://127.0.0.1:${server.port}`, { origin: GAME });
			sockets.push(ws);
			ws.on('error', () => {});
			return createMpClient(socketLink<RoomUp, RoomDown>(ws as unknown as SocketLike, isRoomDown), {
				name
			});
		};
		const rick = page('Rick');
		const lisa = page('Lisa');
		expect(await waitFor(() => rick.you !== null && lisa.you !== null)).toBe(true);
		for (let t = 1; t <= 6; t++) {
			const f = flight(0, t);
			rick.send(f.record, f.pose);
		}
		const seen = await waitFor(() => lisa.latest(rick.you!));
		expect(seen).toEqual(flight(0, 6).pose);
		expect(lisa.roster.map((r) => r.name)).toEqual(['Rick', 'Lisa']);
	});
});

describe('many worlds on one server (#2214)', () => {
	it('filling world-1 opens a fresh world-2, ninth join to world-1 is refused full, and GET /worlds lists both in order', async () => {
		const server = await serve({ seats: 2 });
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send({ ...hello('P1'), world: 'world-1' });
		await waitFor(kindOf(a, 'welcome'));
		b.send({ ...hello('P2'), world: 'world-1' });
		await waitFor(kindOf(b, 'welcome'));

		// world-1 is now full (2/2), so a fresh world-2 should exist
		const res = await getWorlds(server.port, GAME);
		const data = JSON.parse(res.body) as {
			worlds: { id: string; playing: number; seats: number }[];
			playing: number;
		};
		expect(data.playing).toBe(2);
		expect(data.worlds.map((x) => `${x.id}:${x.playing}/${x.seats}`)).toEqual([
			'world-1:2/2',
			'world-2:0/2'
		]);

		// Joining the full world-1 specifically is refused `full`
		const c = await dial(server.port);
		c.send({ ...hello('P3'), world: 'world-1' });
		expect(await waitFor(kindOf(c, 'refused'))).toEqual({ kind: 'refused', why: 'full' });
	});

	it('a full world names the seat it keeps: a stranger is still refused, its token gets it back (#4429)', async () => {
		const server = await serve({ seats: 2 });
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send({ ...hello('P1'), world: 'world-1' });
		const seated = (await waitFor(kindOf(a, 'welcome'))) as { you: number; token: string };
		b.send({ ...hello('P2'), world: 'world-1' });
		await waitFor(kindOf(b, 'welcome'));
		const listed = async () => {
			const { body } = await getWorlds(server.port, GAME);
			return (JSON.parse(body) as { worlds: { id: string }[] }).worlds.find(
				(w) => w.id === 'world-1'
			);
		};
		expect(await listed()).not.toHaveProperty('held');
		a.ws.terminate();
		await sleep(100);
		expect(await listed()).toMatchObject({ playing: 2, seats: 2, held: [seated.you] });

		const stranger = await dial(server.port);
		stranger.send({ ...hello('P3'), world: 'world-1' });
		expect(await waitFor(kindOf(stranger, 'refused'))).toEqual({ kind: 'refused', why: 'full' });

		const back = await dial(server.port);
		back.send({ ...hello('P1'), world: 'world-1', token: seated.token });
		expect(await waitFor(kindOf(back, 'welcome'))).toMatchObject({ you: seated.you });
		expect(await listed()).not.toHaveProperty('held');
	});

	it('a join racing the last seat: one gets welcome, the other gets refused full', async () => {
		const server = await serve({ seats: 1 });
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send({ ...hello('Racer1'), world: 'world-1' });
		b.send({ ...hello('Racer2'), world: 'world-1' });
		const [ma, mb] = await Promise.all([
			waitFor(() => a.heard.find((m) => m.kind === 'welcome' || m.kind === 'refused')),
			waitFor(() => b.heard.find((m) => m.kind === 'welcome' || m.kind === 'refused'))
		]);
		const kinds = [ma?.kind, mb?.kind].sort();
		expect(kinds).toEqual(['refused', 'welcome']);
		const ref = ma?.kind === 'refused' ? ma : mb;
		expect(ref).toEqual({ kind: 'refused', why: 'full' });
	});

	it('an empty world that is not the only fresh one closes after emptyCloseMs', async () => {
		const server = await serve({ seats: 2, emptyCloseMs: 80 });
		const a = await dial(server.port);
		const b = await dial(server.port);
		a.send({ ...hello('P1'), world: 'world-1' });
		await waitFor(kindOf(a, 'welcome'));
		b.send({ ...hello('P2'), world: 'world-1' });
		await waitFor(kindOf(b, 'welcome'));
		// world-1 is full (2/2) -> world-2 opened (0/2). Join world-2 so it is active & fresh (1/2).
		const c = await dial(server.port);
		c.send({ ...hello('P3'), world: 'world-2' });
		await waitFor(kindOf(c, 'welcome'));
		// Both players leave world-1 -> world-1 is empty, while world-2 is fresh (1/2).
		a.send({ kind: 'bye' });
		b.send({ kind: 'bye' });
		a.ws.close();
		b.ws.close();
		await sleep(200);
		const res = await getWorlds(server.port, GAME);
		const data = JSON.parse(res.body) as { worlds: { id: string }[] };
		expect(data.worlds.some((x) => x.id === 'world-1')).toBe(false);
		expect(data.worlds.some((x) => x.id === 'world-2')).toBe(true);
	});

	it('answers ping with pong carrying the same timestamp', async () => {
		const server = await serve();
		const a = await dial(server.port);
		a.send({ kind: 'ping', t: 12345 });
		const pong = await waitFor(() => a.heard.find((m) => m.kind === 'pong'));
		expect(pong).toEqual({ kind: 'pong', t: 12345 });
	});

	it('eight sockets from one forwarded address are all seated and the ninth connection is refused', async () => {
		const server = await serve();
		const headers = { [FORWARDED_HEADER]: '9.9.9.9' };
		for (let i = 0; i < 8; i++) {
			const s = await dial(server.port, GAME, headers);
			expect(s.opened).toBe(true);
			s.send(hello(`P${i}`));
			await waitFor(kindOf(s, 'welcome'));
		}
		expect((await dial(server.port, GAME, headers)).opened).toBe(false);
	});

	it('refuses with busy at the room cap when all rooms are full', async () => {
		const server = await serve({ seats: 1, maxRooms: 1 });
		const a = await dial(server.port);
		a.send(hello('P1'));
		await waitFor(kindOf(a, 'welcome'));
		const b = await dial(server.port);
		b.send(hello('P2'));
		expect(await waitFor(kindOf(b, 'refused'))).toEqual({ kind: 'refused', why: 'busy' });
	});
});

/** Start, once the room would take it; true when the game is on. */
async function begin(page: Dialed): Promise<boolean> {
	const lobbies = () =>
		page.heard.flatMap((m) => (m.kind === 'lobby' || m.kind === 'welcome' ? [m.lobby] : []));
	page.send({ kind: 'loaded' });
	await waitFor(() => lobbies().at(-1)?.start.length, 3000);
	page.send({ kind: 'start' });
	return (await waitFor(() => lobbies().at(-1) === null, 3000)) ?? false;
}

describe('a shared world on the server (#2434)', () => {
	const list = async (port: number, query: string) => {
		const res = await fetch(`http://127.0.0.1:${port}/worlds${query}`, {
			headers: { origin: GAME }
		});
		return ((await res.json()) as { worlds: { id: string; playing: number; wave: number }[] })
			.worlds;
	};

	it('is listed apart, built when somebody first joins, and steps them', async () => {
		// Open air for a city: building one holds up this process, sockets and all, for
		// longer than any wait here on a busy machine (core/net/mp/hostedWorld.test has the city).
		const built: number[] = [];
		const worldRules = (seed: number) => {
			built.push(seed);
			return OPEN_AIR;
		};
		const server = await serve({ maxShared: 1, seats: 1, worldRules });
		const relays = await list(server.port, '');
		const offered = await list(server.port, '?shared=1');
		expect(offered).toHaveLength(1);
		expect(built).toEqual([]);
		expect(relays.map((w) => w.id)).not.toContain(offered[0]!.id);
		const a = await dial(server.port);
		a.send({ ...hello(), world: offered[0]!.id });
		const welcome = await waitFor(kindOf(a, 'welcome'), 5000);
		expect(built).toHaveLength(1);
		expect(welcome).toMatchObject({
			shared: true,
			token: expect.stringMatching(/^[0-9a-f-]{36}$/)
		});
		a.send({ kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		const world = await waitFor(kindOf(a, 'world'), 5000);
		expect(world).toMatchObject({ entry: 1, snap: { base: null } });
		// The relay's list knows nothing of it; the shared one has it, and no room for another.
		expect(await list(server.port, '')).toEqual(relays);
		expect((await list(server.port, '?shared=1')).map((w) => w.playing)).toEqual([1]);
		const b = await dial(server.port);
		b.send({ ...hello(), world: offered[0]!.id });
		expect(await waitFor(kindOf(b, 'refused'), 5000)).toEqual({ kind: 'refused', why: 'full' });
		const c = await dial(server.port);
		c.send({ ...hello(), world: 'shared-2' });
		expect(await waitFor(kindOf(c, 'refused'), 5000)).toEqual({ kind: 'refused', why: 'busy' });
	});

	it('one that cannot be built, or that breaks, ends alone: the relays go on', async () => {
		const spoilt = {
			get spawn(): never {
				throw new Error('no such city');
			}
		};
		for (const worldRules of [
			() => {
				throw new Error('no city');
			},
			() => spoilt as unknown as RunRules
		]) {
			const server = await serve({ worldRules });
			const a = await dial(server.port);
			a.send({ ...hello(), world: 'shared-1' });
			await waitFor(() => a.heard.length > 0);
			a.send({ kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
			const b = await dial(server.port);
			b.send(hello());
			expect(await waitFor(kindOf(b, 'welcome'))).not.toBeNull();
			const from = server.ticks;
			expect(await waitFor(() => server.ticks > from + 3)).toBe(true);
			expect(await list(server.port, '?shared=1')).toMatchObject([{ playing: 0 }]);
		}
	});

	it('a plain link lists and joins a shared world; `?mpworld=off` still gets a relay (#3023)', async () => {
		const server = await serve({ worldRules: () => OPEN_AIR });
		const joined: (boolean | undefined)[] = [];
		for (const link of ['', '?mpworld=off']) {
			const listed = await fetchWorlds(`ws://127.0.0.1:${server.port}`, {
				shared: pickMpWorld(link),
				fetchImpl: (url, init) => fetch(url, { ...init, headers: { origin: GAME } })
			});
			const page = await dial(server.port);
			page.send({ ...hello(), world: listed.ok ? listed.data.worlds[0]!.id : 'none' });
			const welcome = await waitFor(kindOf(page, 'welcome'), 5000);
			joined.push(welcome?.kind === 'welcome' ? !!welcome.shared : undefined);
		}
		expect(joined).toEqual([true, false]);
	});

	it('a shared world that closes lets go of a page still on it, so none comes back to a dead one (#3023)', async () => {
		const server = await serve({ emptyCloseMs: 80, worldRules: () => OPEN_AIR });
		const away = await dial(server.port);
		away.send({ ...hello(), world: 'shared-1' });
		await waitFor(kindOf(away, 'welcome'), 5000);
		// Its seat is given up and its socket stays, as the room does to a player away too long.
		away.send({ kind: 'bye' });
		await waitFor(() => away.ws.readyState === away.ws.CLOSED, 3000);
		expect(away.ws.readyState).toBe(away.ws.CLOSED);
		expect((await list(server.port, '?shared=1')).map((w) => w.id)).toEqual(['shared-2']);
	});

	it('a plain link joins the waves; `?mpcoop=off`, `?mpworld=off` and an older page never do (#3291)', async () => {
		const built: boolean[] = [];
		const worldRules = (_seed: number, waves: boolean) => {
			built.push(waves);
			return waves ? SMALL : OPEN_AIR;
		};
		const server = await serve({ worldRules });
		/** What a page asking for `kind` is offered, and what the welcome of the first says of it. */
		const joins = async (kind: { shared: boolean; waves?: boolean }) => {
			const listed = await fetchWorlds(`ws://127.0.0.1:${server.port}`, {
				...kind,
				fetchImpl: (url, init) => fetch(url, { ...init, headers: { origin: GAME } })
			});
			const ids = listed.ok ? listed.data.worlds.map((w) => w.id) : [];
			const page = await dial(server.port);
			// With none to join yet, a page asks for a new one (#4494).
			const create = listed.ok && !ids.length ? listed.data.offers?.[0]?.create : undefined;
			page.send({ ...hello(), ...(create ? { create } : { world: ids[0] ?? 'none' }) });
			const welcome = await waitFor(kindOf(page, 'welcome'), 5000);
			const { shared, waves } = welcome?.kind === 'welcome' ? welcome : {};
			return { ids, shared, waves };
		};
		const asks = (link: string) => ({ shared: pickMpWorld(link), waves: pickMpCoop(link) });
		expect(await joins(asks(''))).toEqual({ ids: [], shared: true, waves: true });
		const coop = await joins(asks(''));
		expect(coop).toMatchObject({ ids: [expect.any(String)], shared: true, waves: true });
		// With that one open and played in, the kill switch reaches another world, without waves.
		const quiet = await joins(asks('?mpcoop=off'));
		expect(quiet).toMatchObject({ ids: [expect.any(String)], shared: true });
		expect(quiet.waves).toBeUndefined();
		expect(quiet.ids).not.toEqual(coop.ids);
		// A page from before #3291, still open: it asks for shared worlds and says nothing of waves.
		const older = await joins({ shared: true });
		expect([older.ids, older.waves]).toEqual([quiet.ids, undefined]);
		expect(built).toEqual([true, false]);
		for (const link of ['?mpworld=off', '?mpworld=off&mpcoop=on']) {
			const relay = await joins(asks(link));
			expect([relay.shared, relay.waves], link).toEqual([undefined, undefined]);
		}
		// Each still lists its own kind alone, and a friend with a plain link finds the first.
		expect((await joins(asks(''))).ids).toEqual(coop.ids);
		expect((await joins(asks('?mpcoop=off'))).ids).toEqual(quiet.ids);
	});

	it('the list says the wave a world is on (#3034)', async () => {
		const start = (): Run => {
			const run = gunner(0);
			return { ...run, waves: { ...run.waves!, index: 11 } };
		};
		const server = await serve({ worldRules: () => SMALL, start, lobby: { alone: 1 } });
		const waves = async () =>
			(await list(server.port, '?shared=1&waves=1&lobby=1')).map((w) => w.wave);
		const page = await dial(server.port);
		page.send({ ...hello(), create: 'city' });
		await waitFor(kindOf(page, 'welcome'), 5000);
		expect(await waves(), 'nobody in it yet').toEqual([1]);
		await begin(page);
		page.send({ kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		await waitFor(kindOf(page, 'world'), 5000);
		expect(await waves()).toEqual([12]);
	});

	it('a page with no world to name joins a relay, never a shared one', async () => {
		const server = await serve();
		expect(await list(server.port, '?shared=1')).toHaveLength(1);
		expect((await list(server.port, '?shared=1'))[0]!.id).toMatch(/^shared/);
		const a = await dial(server.port);
		a.send(hello());
		expect(await waitFor(kindOf(a, 'welcome'))).not.toHaveProperty('shared');
	});
});

describe('worlds players ask for, and their lobbies (#4494)', () => {
	const listed = async (port: number, query = '?shared=1&waves=1&lobby=1') => {
		const res = await fetch(`http://127.0.0.1:${port}/worlds${query}`, {
			headers: { origin: GAME }
		});
		return (await res.json()) as {
			worlds: { id: string; playing: number; wave: number; lobby?: boolean }[];
			offers?: unknown;
		};
	};
	const small = { worldRules: () => SMALL };
	const create = { ...hello('Rick'), create: 'city' };

	it('none runs until somebody asks: a new one is an offer, and whoever asks is its host', async () => {
		const built: number[] = [];
		const worldRules = (seed: number) => {
			built.push(seed);
			return SMALL;
		};
		const server = await serve({ worldRules });
		expect(await listed(server.port)).toMatchObject({
			worlds: [],
			offers: [{ biome: 'City', create: 'city' }, { biome: 'Earth' }]
		});
		expect(built).toEqual([]);
		const rick = await dial(server.port);
		rick.send(create);
		expect(await waitFor(kindOf(rick, 'welcome'), 3000)).toMatchObject({
			you: 1,
			waves: true,
			lobby: { host: 1 }
		});
		expect(built).toHaveLength(1);
		const { worlds, offers } = await listed(server.port);
		expect(worlds).toMatchObject([{ playing: 1, wave: 1, lobby: true }]);
		// It is told which one it got: after a game it comes back by that name.
		expect(rick.heard.find((m) => m.kind === 'welcome')).toMatchObject({ world: worlds[0]!.id });
		expect(offers).toHaveLength(2);
	});

	it('two join by the list, see each other’s names, and start together; then the list says its wave', async () => {
		const server = await serve(small);
		const rick = await dial(server.port);
		rick.send(create);
		await waitFor(kindOf(rick, 'welcome'), 3000);
		const [world] = (await listed(server.port)).worlds;
		const lisa = await dial(server.port);
		lisa.send({ ...hello('Lisa'), world: world?.id ?? 'none' });
		expect(await waitFor(kindOf(lisa, 'welcome'), 3000)).toMatchObject({ lobby: { host: 1 } });
		lisa.send({ kind: 'loaded' });
		lisa.send({ kind: 'start' });
		expect(await begin(rick)).toBe(true);
		expect(await waitFor(() => lisa.heard.some((m) => m.kind === 'lobby' && !m.lobby))).toBe(true);
		const [now] = (await listed(server.port)).worlds;
		expect(now).toMatchObject({ playing: 2, wave: 1 });
		expect(now).not.toHaveProperty('lobby');
		// Somebody new goes straight into the game.
		const max = await dial(server.port);
		max.send({ ...hello('Max'), world: world!.id });
		expect(await waitFor(kindOf(max, 'welcome'), 3000)).not.toHaveProperty('lobby');
	});

	it('at the cap nobody can ask for another, and those there can still be joined', async () => {
		const server = await serve({ ...small, maxWorlds: 2 });
		for (let i = 0; i < 2; i++) {
			const page = await dial(server.port);
			page.send(create);
			expect(await waitFor(kindOf(page, 'welcome'), 3000)).not.toBeNull();
		}
		const late = await dial(server.port);
		late.send(create);
		expect(await waitFor(kindOf(late, 'refused'), 3000)).toEqual({ kind: 'refused', why: 'cap' });
		const { worlds } = await listed(server.port);
		expect(worlds).toHaveLength(2);
		late.send({ ...hello('Late'), world: worlds[0]!.id });
		expect(await waitFor(kindOf(late, 'welcome'), 3000)).toMatchObject({ you: 2 });
	});

	it('nor while as many play as the server can carry, however few worlds they are in', async () => {
		const server = await serve({ ...small, maxPlaying: 1 });
		const page = await dial(server.port);
		page.send(create);
		expect(await waitFor(kindOf(page, 'welcome'), 3000)).not.toBeNull();
		const late = await dial(server.port);
		late.send(create);
		expect(await waitFor(kindOf(late, 'refused'), 3000)).toEqual({ kind: 'refused', why: 'cap' });
	});

	it('an empty lobby closes, and its id is no way into another', async () => {
		const server = await serve({ ...small, emptyCloseMs: 80 });
		const page = await dial(server.port);
		page.send(create);
		expect(await waitFor(kindOf(page, 'welcome'), 3000)).not.toBeNull();
		const [{ id } = { id: 'none' }] = (await listed(server.port)).worlds;
		expect(id).not.toBe('none');
		page.send({ kind: 'bye' });
		await waitFor(() => page.ws.readyState === page.ws.CLOSED, 3000);
		expect((await listed(server.port)).worlds).toEqual([]);
		const late = await dial(server.port);
		late.send({ ...hello(), world: id });
		expect(await waitFor(kindOf(late, 'refused'), 3000)).toEqual({ kind: 'refused', why: 'gone' });
	});

	it('a page from before the lobby is offered a world still, and told of the new version on joining it', async () => {
		const server = await serve(small);
		const page = await dial(server.port);
		page.send(create);
		expect(await waitFor(kindOf(page, 'welcome'), 3000)).toMatchObject({ lobby: { host: 1 } });
		for (const query of ['?shared=1&waves=1', '?shared=1', '']) {
			const { worlds, offers } = await listed(server.port, query);
			expect(offers, query).toBeUndefined();
			expect(worlds.length, query).toBeGreaterThan(0);
			for (const { id } of [...worlds, { id: 'coop-99' }]) {
				const old = await dial(server.port);
				old.send({ ...hello('Old', 30), world: id });
				expect(await waitFor(kindOf(old, 'refused')), `${query} ${id}`).toEqual({
					kind: 'refused',
					why: 'version'
				});
			}
		}
	});

	it('everybody down, the same players are back in its lobby, and it is never offered while lost', async () => {
		const start = (): Run => {
			const run = gunner(0);
			const mia = { atMs: run.clock, afoot: false, at: run.craft.position, from: null, wave: 0 };
			return { ...run, death: { ...run.death, mia } };
		};
		const server = await serve({ ...small, start, lostMs: 400, lobby: { alone: 1 } });
		const page = await dial(server.port);
		page.send(create);
		await waitFor(kindOf(page, 'welcome'), 3000);
		expect(await begin(page)).toBe(true);
		page.send({ kind: 'enter', entry: 1, screen: PLAIN_SCREEN });
		await waitFor(kindOf(page, 'world'), 3000);
		page.send({
			kind: 'input',
			records: [toWire(record(0))],
			pose: null,
			world: { entry: 1, snap: null }
		});
		const ids = async () => (await listed(server.port)).worlds.map((w) => !!w.lobby);
		const until = Date.now() + 300;
		while ((await ids()).length && Date.now() < until) await sleep(20);
		expect(await ids()).toEqual([]);
		const said = page.heard.length;
		const back = await waitFor(
			() => page.heard.slice(said).find((m) => m.kind === 'lobby' && m.lobby),
			3000
		);
		expect(back).toMatchObject({ lobby: { host: 1, loaded: [] } });
		expect(await ids()).toEqual([true]);
		expect(page.ws.readyState).toBe(page.ws.OPEN);
	});
});

describe('the cars on the wire (#2489)', () => {
	it('the fullest message a page sends is inside the payload cap', () => {
		const long = -1234.567;
		const state = { pitch: -0.1234, roll: -0.1234, lift: -0.123, health: 0.1234 };
		const car = { key: 9_999_999_999_999, ...state, dead: false, blown: false };
		const message: RoomUp = {
			kind: 'input',
			records: Array.from({ length: RECORDS_MAX }, (_, i) => toWire(walking(0, 60_000 + i))),
			pose: { ...walked(0, 60_000), car: { ...car, seat: 'passenger' } },
			cars: Array.from({ length: CARS_UP }, () => ({
				...car,
				x: long,
				y: long,
				z: long,
				heading: -3.1234,
				mid: 0.123,
				rev: 99_999
			}))
		};
		expect(isRoomUp(message)).toBe(true);
		expect(wireBytes(message)).toBeLessThanOrEqual(PAYLOAD_MOST);
	});
});
