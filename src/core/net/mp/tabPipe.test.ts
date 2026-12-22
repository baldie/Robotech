import { MessageChannel } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { createManualClock } from './clock';
import { createRoomHost, type RoomHost } from './host';
import type { RoomDown, RoomUp } from './messages';
import { createRoom } from './room';
import { flight } from './script.checks';
import { createSimTransport, type Link } from './sim';
import { broadcastLink, portLink, serveBroadcast, type Channel } from './tabPipe';
import { isRoomDown, isRoomUp } from './wire';
import { createMpClient } from './client';
import type { Port } from '../port';

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 2));

/**
 * Two clients and a room, 30 ticks of the scripted flight: each tick both
 * clients send, the pipe settles, the room ticks, the pipe settles. Returns
 * every message each client heard, in order.
 */
async function session(
	connect: (host: RoomHost) => Link<RoomUp, RoomDown>[],
	flush: () => Promise<void>
) {
	const host = createRoomHost(createRoom());
	const links = connect(host);
	const heard: RoomDown[][] = links.map(() => []);
	links.forEach((link, i) => link.onMessage((m) => heard[i]!.push(m)));
	const clients = links.map((link, i) => createMpClient(link, { name: ['Rick', 'Lisa'][i]! }));
	await flush();
	for (let tick = 0; tick < 30; tick++) {
		clients.forEach((c, i) => {
			const did = flight(i, tick);
			c.send(did.record, did.pose);
		});
		await flush();
		host.tick();
		await flush();
	}
	clients.forEach((c) => c.close());
	return heard;
}

/** The same session on the simulated perfect pipe. */
function simulated() {
	const clock = createManualClock();
	return session(
		(host) =>
			[0, 1].map(() => {
				const pipe = createSimTransport<RoomUp, RoomDown>(clock);
				host.connect(pipe.server);
				return pipe.client;
			}),
		async () => clock.advance(0)
	);
}

describe('the tab pipe carries the same session as the simulated pipe (#1556)', () => {
	it('over two ends of a real MessageChannel (a SharedWorker port and the page)', async () => {
		const ports: { close(): void }[] = [];
		const real = await session(
			(host) =>
				[0, 1].map(() => {
					const { port1, port2 } = new MessageChannel();
					ports.push(port1, port2);
					host.connect(portLink<RoomDown, RoomUp>(port2 as unknown as Port, isRoomUp));
					return portLink<RoomUp, RoomDown>(port1 as unknown as Port, isRoomDown);
				}),
			settle
		);
		for (const p of ports) p.close();
		const expected = await simulated();
		expect(real[0]!.length).toBeGreaterThan(10);
		expect(real).toEqual(expected);
	});

	it('over a BroadcastChannel that the page holding the room answers', async () => {
		const name = `mptabs-test-${Math.random()}`;
		const channels: Channel[] = [];
		const open = () => {
			const c = new BroadcastChannel(name) as unknown as Channel;
			channels.push(c);
			return c;
		};
		const real = await session((host) => {
			serveBroadcast(open(), host);
			return ['page-a', 'page-b'].map((id) =>
				broadcastLink<RoomUp, RoomDown>(open(), id, isRoomDown)
			);
		}, settle);
		for (const c of channels) c.close();
		expect(real[0]!.length).toBeGreaterThan(10);
		expect(real).toEqual(await simulated());
	});

	it("drops what is not a room message, at the page's end and the room's", async () => {
		const { port1, port2 } = new MessageChannel();
		const page = portLink<RoomUp, RoomDown>(port1 as unknown as Port, isRoomDown);
		const room = portLink<RoomDown, RoomUp>(port2 as unknown as Port, isRoomUp);
		const atPage: unknown[] = [];
		const atRoom: unknown[] = [];
		page.onMessage((m) => atPage.push(m));
		room.onMessage((m) => atRoom.push(m));
		port2.postMessage({ kind: 'snap', data: 'nope' });
		port1.postMessage({ kind: 'hello', v: 'x' });
		page.send({ kind: 'bye' });
		await settle();
		expect(atPage).toEqual([]);
		expect(atRoom).toEqual([{ kind: 'bye' }]);
		port1.close();
		port2.close();
	});
});
