// The page's WebSocket link (#1799, spec section 10 "Phase 1b", written first).
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createMpClient } from './client';
import type { RoomDown, RoomUp } from './messages';
import { hostLine, socketLink, type SocketLike } from './socketLink';
import { isRoomDown } from './wire';

/** A WebSocket the test opens, feeds and closes by hand. */
function fakeSocket() {
	const listeners = new Map<string, ((e: { data: unknown }) => void)[]>();
	const sent: string[] = [];
	const socket = {
		readyState: 0,
		send(data: string) {
			if (socket.readyState !== 1) throw new Error('InvalidStateError: still connecting');
			sent.push(data);
		},
		close() {
			socket.fire('close');
		},
		addEventListener(type: string, l: (e: { data: unknown }) => void) {
			listeners.set(type, [...(listeners.get(type) ?? []), l]);
		},
		fire(type: string, data?: unknown) {
			if (type === 'open') socket.readyState = 1;
			if (type === 'close') socket.readyState = 3;
			for (const l of listeners.get(type) ?? []) l({ data });
		}
	};
	return { socket, sent };
}

const roster = { kind: 'roster', roster: [{ id: 1, name: 'Rick', colour: '#ff0000' }] } as const;

describe('the page end of a WebSocket (#1799)', () => {
	it('sends made while it connects wait for the open, then go as JSON, in order', () => {
		const { socket, sent } = fakeSocket();
		const link = socketLink<RoomUp, RoomDown>(socket as unknown as SocketLike, isRoomDown);
		expect(link.state).toBe('connecting');
		expect(link.open).toBe(true);
		link.send({ kind: 'bye' });
		link.send({ kind: 'hello', v: 1, name: 'Rick' });
		expect(sent).toEqual([]);
		socket.fire('open');
		expect(link.state).toBe('open');
		expect(sent.map((s) => JSON.parse(s) as RoomUp)).toEqual([
			{ kind: 'bye' },
			{ kind: 'hello', v: 1, name: 'Rick' }
		]);
		link.send({ kind: 'bye' });
		expect(sent).toHaveLength(3);
		expect(link.lossy).toBeFalsy();
	});

	it('what arrives is parsed and checked at the door: not JSON, or not a room message, is dropped', () => {
		const { socket } = fakeSocket();
		const link = socketLink<RoomUp, RoomDown>(socket as unknown as SocketLike, isRoomDown);
		const heard: RoomDown[] = [];
		link.onMessage((m) => heard.push(m));
		socket.fire('open');
		socket.fire('message', 'not json {');
		socket.fire('message', JSON.stringify({ kind: 'launch' }));
		socket.fire('message', new Uint8Array([1, 2, 3]));
		socket.fire('message', JSON.stringify(roster));
		expect(heard).toEqual([roster]);
	});

	it('a socket that never opens (no server) closes the link once, and nothing is sent', () => {
		const { socket, sent } = fakeSocket();
		const link = socketLink<RoomUp, RoomDown>(socket as unknown as SocketLike, isRoomDown);
		let closes = 0;
		link.onClose(() => closes++);
		link.send({ kind: 'bye' });
		socket.fire('error');
		socket.fire('close');
		expect([link.state, link.open, closes, sent.length]).toEqual(['closed', false, 1, 0]);
		link.send({ kind: 'bye' });
		expect(sent).toEqual([]);
	});

	it("the tracer's line: connecting, offline with no server, reload on a newer server, nothing once seated", () => {
		const url = 'ws://localhost:4188';
		expect(hostLine('connecting', false, null, url)).toMatch(
			/^Connecting to ws:\/\/localhost:4188/
		);
		expect(hostLine('closed', false, null, url)).toMatch(/^offline/i);
		expect(hostLine('closed', false, null, url)).toContain(url);
		expect(hostLine('closed', true, null, url)).toMatch(/^offline/i);
		expect(hostLine('open', false, 'version', url)).toMatch(/Reload to update/);
		expect(hostLine('open', false, 'full', url)).toMatch(/full/);
		expect(hostLine('open', true, null, url)).toBe('');
	});

	it('with the server unreachable the client starts, waits on nothing, and the line says offline', async () => {
		// A port that was free a moment ago: nothing listens there now.
		const probe = createServer();
		await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done));
		const port = (probe.address() as AddressInfo).port;
		await new Promise<void>((done) => probe.close(() => done()));
		const url = `ws://127.0.0.1:${port}`;
		const link = socketLink<RoomUp, RoomDown>(
			new WebSocket(url) as unknown as SocketLike,
			isRoomDown
		);
		const client = createMpClient(link, { name: 'Rick' });
		expect(client.you).toBeNull();
		let closed = false;
		link.onClose(() => (closed = true));
		for (let i = 0; i < 200 && !closed; i++) await new Promise((r) => setTimeout(r, 10));
		expect(link.state).toBe('closed');
		expect(hostLine(link.state, client.you !== null, client.refused, url)).toMatch(/^offline/i);
	});
});
