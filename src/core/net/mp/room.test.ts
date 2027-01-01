import { describe, expect, it } from 'vitest';
import type { Press } from '../messages';
import { createHarness } from './harness';
import { createRoom } from './room';
import { SEAT_COLOURS } from './colour';
import { flight, line, record } from './script.checks';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { toWire } from './wire';
import { decodeSnap } from './snap';
import { createManualClock } from './clock';
import { createSimTransport, type SimOptions } from './sim';
import { createMpClient } from './client';

const hello = (name = 'Rick'): RoomUp => ({ kind: 'hello', v: MP_VERSION, name });
const red = SEAT_COLOURS[0]!.hex;
const blue = SEAT_COLOURS[1]!.hex;
const kinds = (out: readonly { to: number; message: RoomDown }[]) =>
	out.map((o) => `${o.to}:${o.message.kind}`);

describe('the seats kept for players whose connection is gone (#4429)', () => {
	it('names one from the drop itself until its token takes it back, or its time is up', () => {
		const room = createRoom({ seats: 2, dropCoastTicks: 5, holdTicks: 10 });
		const first = room.receive(1, hello('Rick'))[0]!.message as { token?: string };
		room.receive(2, hello('Lisa'));
		room.leave(1);
		// Before the roster calls it held: the page is back at the title sooner than that.
		expect(room.roster[0]!.held).toBeUndefined();
		expect(room.dropped).toEqual([1]);
		for (let i = 0; i < 8; i++) room.tick();
		expect(room.roster[0]!.held).toBe(true);
		expect(room.dropped).toEqual([1]);
		room.receive(3, { ...hello('Rick'), token: first.token! } as RoomUp);
		expect(room.dropped).toEqual([]);
		room.leave(3);
		expect(room.dropped).toEqual([1]);
		for (let i = 0; i < 20; i++) room.tick();
		expect(room.roster.map((r) => r.id)).toEqual([2]);
		expect(room.dropped).toEqual([]);
	});
});

describe('seats (#1556, spec section 4.4)', () => {
	it('welcomes the first hello as seat 1 in red, and the second as seat 2 in blue, telling both', () => {
		const room = createRoom();
		const first = room.receive(10, hello('Rick'));
		expect(first[0]).toEqual({
			to: 10,
			message: expect.objectContaining({
				kind: 'welcome',
				v: MP_VERSION,
				you: 1,
				tick: 0,
				roster: [{ id: 1, name: 'Rick', colour: red }],
				seed: null,
				token: expect.any(String)
			})
		});
		const second = room.receive(20, hello('  Lisa​ '));
		expect(kinds(second)).toEqual(['20:welcome', '10:roster']);
		expect(room.roster).toEqual([
			{ id: 1, name: 'Rick', colour: red },
			{ id: 2, name: 'Lisa', colour: blue }
		]);
	});

	it('refuses another version, and a ninth seat', () => {
		const room = createRoom();
		expect(room.receive(1, { kind: 'hello', v: MP_VERSION + 1, name: 'Old' })).toEqual([
			{ to: 1, message: { kind: 'refused', why: 'version' } }
		]);
		for (let c = 1; c <= 8; c++) room.receive(c, hello(`P${c}`));
		expect(room.receive(9, hello('Ninth'))).toEqual([
			{ to: 9, message: { kind: 'refused', why: 'full' } }
		]);
		expect(room.roster).toHaveLength(8);
	});

	it('frees a seat and its colour on leave or bye, and tells the others', () => {
		const room = createRoom();
		room.receive(1, hello('Rick'));
		room.receive(2, hello('Lisa'));
		expect(kinds(room.receive(1, { kind: 'bye' }))).toEqual(['2:roster']);
		expect(kinds(room.receive(2, { kind: 'bye' }))).toEqual([]);
		expect(room.roster).toEqual([]);
		room.receive(3, hello('Max'));
		expect(room.roster[0]).toMatchObject({ id: 3, colour: red });
	});

	it('lets a silent seat go, and tells the others', () => {
		const room = createRoom({ silentTicks: 10 });
		room.receive(1, hello('Rick'));
		room.receive(2, hello('Lisa'));
		const out: string[] = [];
		for (let t = 0; t < 12; t++) {
			room.receive(2, { kind: 'input', records: [], pose: null });
			out.push(...kinds(room.tick().out).filter((k) => k.endsWith('roster')));
		}
		expect(room.roster.map((r) => r.name)).toEqual(['Lisa']);
		expect(out).toEqual(['2:roster']);
	});

	it('answers input from a connection with no seat with gone, so it can say hello again', () => {
		const room = createRoom();
		expect(room.receive(5, { kind: 'input', records: [], pose: null })).toEqual([
			{ to: 5, message: { kind: 'refused', why: 'gone' } }
		]);
	});

	it('numbers duplicate names, reuses freed numbers, and catches Cyrillic look-alikes (#2217)', () => {
		const room = createRoom({ seed: 42 });
		room.receive(1, hello('Rick'));
		room.receive(2, hello('Rick'));
		room.receive(3, hello('Rick'));
		expect(room.roster.map((r) => r.name)).toEqual(['Rick', 'Rick 2', 'Rick 3']);

		// Number reuse after a leave
		room.receive(2, { kind: 'bye' });
		room.receive(4, hello('Rick'));
		expect(room.roster.map((r) => r.name)).toEqual(['Rick', 'Rick 3', 'Rick 2']);

		// Cyrillic look-alike (Cyrillic і U+0456) gets a number
		room.receive(5, hello('R\u0456ck'));
		expect(room.roster.find((r) => r.id === 5)?.name).toBe('Rick 4');

		// Long duplicate still fits within 16 characters
		room.receive(6, hello('Maximilian Sterl'));
		room.receive(7, hello('Maximilian Sterl'));
		const dupLong = room.roster.find((r) => r.id === 7)?.name ?? '';
		expect([...dupLong].length).toBeLessThanOrEqual(16);
		expect(dupLong.endsWith(' 2')).toBe(true);
	});

	it('seats two joins picking the same colour in one tick with distinct colours, and generates seats 6 to 8 (#2217)', () => {
		const room = createRoom({ seed: 99 });
		room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'A', colour: blue });
		room.receive(2, { kind: 'hello', v: MP_VERSION, name: 'B', colour: blue });
		expect(room.roster).toHaveLength(2);
		expect(room.roster[0]!.colour).toBe(blue);
		expect(room.roster[1]!.colour).toBe(red);

		for (let c = 3; c <= 8; c++) room.receive(c, hello(`P${c}`));
		const colours = room.roster.map((r) => r.colour);
		expect(new Set(colours).size).toBe(8);
		// Repeatable from the same seed
		const room2 = createRoom({ seed: 99 });
		room2.receive(1, { kind: 'hello', v: MP_VERSION, name: 'A', colour: blue });
		room2.receive(2, { kind: 'hello', v: MP_VERSION, name: 'B', colour: blue });
		for (let c = 3; c <= 8; c++) room2.receive(c, hello(`P${c}`));
		expect(room2.roster.map((r) => r.colour)).toEqual(colours);
	});
});

describe("a seat's queue and latch (#1556, spec section 4.3)", () => {
	/** Each player presses `transform` on ticks 10, 40 and 41, `missile` on 41, fires from 50. */
	const pressing = (i: number, tick: number) => {
		const presses: Press[] = [];
		if (tick === 10 || tick === 40 || tick === 41) presses.push('transform');
		if (tick === 41) presses.push('missile');
		return tick < 90
			? { record: record(tick, { presses, fire: tick >= 50 }), pose: line(i, tick) }
			: null;
	};
	const pipes: [string, SimOptions][] = [
		['a perfect pipe', {}],
		['a 150 ms pipe', { delay: 150 }]
	];

	it.each(pipes)(
		'on %s, every record is read once, in order, and every press exactly once',
		(_, pipe) => {
			const h = createHarness({ players: 2, clock: 'host', pipes: pipe, script: pressing });
			h.run(3000);
			for (const seat of [1, 2]) {
				const reads = h.reads.map((r) => r.get(seat)).filter((r) => r !== undefined);
				const fresh = reads.filter(
					(r, i) => i === 0 || r.record.tick !== reads[i - 1]!.record.tick
				);
				expect(fresh.map((r) => r.record.tick)).toEqual(Array.from({ length: 90 }, (_, t) => t));
				const pressed = reads.flatMap((r) => r.presses);
				expect(pressed.filter((p) => p === 'transform')).toHaveLength(3);
				expect(pressed.filter((p) => p === 'missile')).toHaveLength(1);
			}
		}
	);

	it.each(pipes)('on %s, an empty queue repeats the last levels without presses', (_, pipe) => {
		const h = createHarness({ players: 1, clock: 'host', pipes: pipe, script: pressing });
		h.run(3000);
		const tail = h.reads.slice(-30).map((r) => r.get(1)!);
		for (const r of tail) {
			expect(r).toBeDefined();
			expect(r.record.tick).toBe(89);
			expect(r.record.held.fire).toBe(true);
			expect(r.presses).toEqual([]);
			expect(r.record.presses).toEqual([]);
		}
	});

	it('skips the oldest of a queue longer than six, its presses still reaching the latch', () => {
		const room = createRoom();
		room.receive(1, hello());
		const records = Array.from({ length: 12 }, (_, t) =>
			toWire(record(t, { presses: t === 0 ? ['launch'] : [] }))
		);
		room.receive(1, { kind: 'input', records: records.slice(0, 6), pose: null });
		room.receive(1, { kind: 'input', records: records.slice(6), pose: null });
		expect(room.queued(1)).toBe(12);
		const first = room.tick().reads.get(1)!;
		expect(first?.record.tick).toBe(1);
		expect(first.presses).toEqual(['launch']);
		expect(room.queued(1)).toBe(10);
	});

	it('takes no record twice, however often it arrives', () => {
		const room = createRoom();
		room.receive(1, hello());
		const records = [0, 1, 2].map((t) => toWire(record(t, { presses: ['transformUp'] })));
		room.receive(1, { kind: 'input', records, pose: null });
		room.receive(1, { kind: 'input', records, pose: null });
		expect(room.queued(1)).toBe(3);
	});
});

describe('two scripted clients, same seed, headless (#1556)', () => {
	const session = (pipes: SimOptions) => {
		const h = createHarness({
			players: 2,
			clock: 'host',
			pipes,
			seed: 5,
			script: flight,
			names: ['Rick', 'Lisa']
		});
		h.run(2000);
		return h;
	};

	it.each([
		['a perfect pipe', {}],
		['150 ms with 50 ms jitter', { delay: 150, jitter: 50 }]
	] as [string, SimOptions][])(
		"on %s, each client's view of the other is the pose the other sent at that tick",
		(_, pipes) => {
			const h = session(pipes);
			const [a, b] = h.clients as [
				ReturnType<typeof createMpClient>,
				ReturnType<typeof createMpClient>
			];
			expect([a.you, b.you].sort()).toEqual([1, 2]);
			const seenByA = a.latest(b.you!)!;
			const seenByB = b.latest(a.you!)!;
			expect(seenByA).toEqual(line(1, seenByA.tick));
			expect(seenByB).toEqual(line(0, seenByB.tick));
			expect(seenByA.tick).toBeGreaterThan(60);
			expect(a.roster.map((r) => r.name).sort()).toEqual(['Lisa', 'Rick']);
		}
	);

	it("leaves a client's own craft to the page: no word of its own seat is kept or drawn", () => {
		const h = session({ delay: 30 });
		for (const c of h.clients) {
			expect(c.latest(c.you!)).toBeNull();
			const drawn = c.remotes(h.clock.now);
			expect(drawn.map((r) => r.id)).toEqual([3 - c.you!]);
			expect(drawn[0]!.colour).toBe(c.you === 1 ? blue : red);
		}
	});

	it('repeats itself on the same seed', () => {
		const one = session({ delay: 150, jitter: 50, drop: 0.05 });
		const two = session({ delay: 150, jitter: 50, drop: 0.05 });
		// Jitter can seat either first: look at the other seat, whichever it is.
		const other = (h: typeof one) => h.clients[0]!.latest(3 - h.clients[0]!.you!);
		expect(other(one)).not.toBeNull();
		expect(other(two)).toEqual(other(one));
		expect(two.reads).toEqual(one.reads);
	});

	it('runs client-clocked for one player, as single player does, with nothing lost', () => {
		const h = createHarness({ players: 1, clock: 'client', pipes: { delay: 20 }, script: flight });
		h.run(1000);
		const ticks = h.reads.map((r) => r.get(1)?.record.tick);
		expect(ticks).toEqual(Array.from({ length: ticks.length }, (_, t) => t));
		expect(ticks.length).toBeGreaterThanOrEqual(54);
	});
});

describe('the client (#1556)', () => {
	it('says hello, then sends its records three to a message with its latest pose', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock);
		const up: RoomUp[] = [];
		pipe.server.onMessage((m) => up.push(m));
		const client = createMpClient(pipe.client, { name: 'Rick' });
		for (let t = 0; t < 7; t++) client.send(record(t), line(0, t));
		clock.advance(0);
		expect(up.map((m) => m.kind)).toEqual(['hello', 'input', 'input']);
		const second = up[2] as Extract<RoomUp, { kind: 'input' }>;
		expect(second.records.map((r) => r.tick)).toEqual([3, 4, 5]);
		expect(second.pose).toEqual(line(0, 5));
	});

	it('keeps the welcome, the roster, a refusal, and drops a message of the wrong shape', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock);
		const client = createMpClient(pipe.client, { name: 'Rick' });
		pipe.server.send({ kind: 'snap', data: [1, 1, 2], ack: null });
		pipe.server.send({
			kind: 'welcome',
			v: MP_VERSION,
			you: 2,
			tick: 9,
			roster: [{ id: 2, name: 'Rick', colour: blue }],
			seed: 7
		});
		clock.advance(0);
		expect(client.you).toBe(2);
		expect(client.seed).toBe(7);
		expect(client.roster).toHaveLength(1);
		expect(client.remotes(0)).toEqual([]);
		pipe.server.send({ kind: 'refused', why: 'full' });
		clock.advance(0);
		expect(client.refused).toBe('full');
	});

	it('says hello again when the room no longer knows it', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock);
		const up: string[] = [];
		pipe.server.onMessage((m) => up.push(m.kind));
		createMpClient(pipe.client, { name: 'Rick' });
		pipe.server.send({ kind: 'refused', why: 'gone' });
		clock.advance(0);
		expect(up).toEqual(['hello', 'hello']);
	});

	it('a world gone before it seated this page is refused, not asked for over and over (#3023)', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock);
		const up: string[] = [];
		pipe.server.onMessage((m) => {
			up.push(m.kind);
			// As the server answers a hello for a world it has closed; three is a loop.
			if (up.length < 3) pipe.server.send({ kind: 'refused', why: 'gone' });
		});
		const client = createMpClient(pipe.client, { name: 'Rick', world: 'shared-1' });
		for (let i = 0; i < 5; i++) clock.advance(1);
		expect(up).toEqual(['hello']);
		expect(client.refused).toBe('gone');
	});

	it('comes back where it was when the room let it go, without stepping again (#1607)', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock);
		const up: RoomUp[] = [];
		pipe.server.onMessage((m) => up.push(m));
		const client = createMpClient(pipe.client, { name: 'Rick' });
		for (let t = 0; t < 3; t++) client.send(record(t), line(0, t));
		// A paused or hidden page sends no records: the room lets its seat go, and it says hello again.
		pipe.server.send({ kind: 'refused', why: 'gone' });
		clock.advance(0);
		up.length = 0;
		client.keepAlive();
		clock.advance(0);
		expect(up).toEqual([{ kind: 'input', records: [], pose: line(0, 2) }]);
	});

	it('the snapshot it hears is the room’s, unpacked', () => {
		const h = createHarness({ players: 2, clock: 'host', script: flight });
		const snaps: number[][] = [];
		h.links[0]!.onMessage((m) => {
			if (m.kind === 'snap') snaps.push([...m.data]);
		});
		h.run(500);
		expect(snaps.length).toBeGreaterThanOrEqual(9);
		const last = decodeSnap(snaps.at(-1)!)!;
		expect(last.players.map((p) => p.id)).toEqual([1, 2]);
	});
});
