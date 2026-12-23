import { describe, expect, it } from 'vitest';
import type { Press } from '../messages';
import { createMpClient } from './client';
import { createManualClock } from './clock';
import { createHarness, type Harness } from './harness';
import { MP_VERSION, type RoomDown, type RoomUp, type SeatId } from './messages';
import { createRoom } from './room';
import { line, record } from './script.checks';
import { createSimTransport, type SimOptions } from './sim';
import { encodeSnap } from './snap';
import { toWire } from './wire';

const hello = (name = 'Rick'): RoomUp => ({ kind: 'hello', v: MP_VERSION, name });
const frameAt = (k: number) => ((k + 1) * 1000) / 60;

/**
 * The whole pipe table (#1558, spec sections 10 and 11). Each pipe carries
 * both ways: the records up, the snapshots and their acknowledgements down.
 */
const TABLE: [string, SimOptions][] = [
	['a perfect pipe', {}],
	['a 50 ms pipe', { delay: 50 }],
	['a 150 ms pipe', { delay: 150 }],
	['a 300 ms pipe', { delay: 300 }],
	['150 ms with 30% jitter', { delay: 150, jitter: 45 }],
	['a pipe dropping 2%', { delay: 50, drop: 0.02 }],
	['a pipe dropping 10%', { delay: 50, drop: 0.1 }],
	[
		'a pipe with 500 ms stalls',
		{
			delay: 50,
			stalls: [
				{ at: 400, ms: 500 },
				{ at: 1300, ms: 500 }
			]
		}
	],
	['a pipe sending duplicates', { delay: 50, duplicate: 0.1 }],
	['a reordering pipe', { delay: 150, jitter: 45, reorder: true }]
];

/**
 * The steady player: one record a tick for 90 ticks, transform on 10, 45 and
 * 80, missile on 46, fire held from 50. The same press is never on two near
 * ticks: a press already waiting in the latch stays one press (core/net/input
 * `latch`), so two transforms skipped into it together are read as one, as
 * the device itself would.
 */
const STEADY_TICKS = 90;
function steadyPresses(tick: number): Press[] {
	const presses: Press[] = [];
	if (tick === 10 || tick === 45 || tick === 80) presses.push('transform');
	if (tick === 46) presses.push('missile');
	return presses;
}

/** The fast player: ten records a tick for 30 ticks (300 records), presses on four of them. */
const FAST_FRAMES = 30;
const FAST_EACH = 10;
const FAST_PRESSED = new Map<number, Press>([
	[5, 'launch'],
	[150, 'transformUp'],
	[151, 'battloid'],
	[293, 'drop']
]);

/** Two players through one pipe each: Steady at one record a tick, Fast at ten. */
function session(pipe: SimOptions, seed: number) {
	const h = createHarness({
		players: 2,
		clock: 'host',
		pipes: pipe,
		seed,
		names: ['Steady', 'Fast'],
		script: (i, tick) =>
			i === 0 && tick < STEADY_TICKS
				? {
						record: record(tick, { presses: steadyPresses(tick), fire: tick >= 50 }),
						pose: line(0, tick)
					}
				: null
	});
	const fast = h.clients[1]!;
	for (let k = 0; k < FAST_FRAMES; k++)
		h.clock.at(frameAt(k), () => {
			for (let j = 0; j < FAST_EACH; j++) {
				const t = k * FAST_EACH + j;
				const press = FAST_PRESSED.get(t);
				fast.send(record(t, { presses: press ? [press] : [] }), line(1, k));
			}
		});
	// The page tells the room it is still here every second (#1607); twice a second here.
	for (let t = 500; t <= 4500; t += 500)
		h.clock.at(t, () => {
			for (const c of h.clients) c.keepAlive();
		});
	const most = { fast: 0 };
	const watch = () => {
		const id = seatOf(h, 'Fast');
		if (id !== null) most.fast = Math.max(most.fast, h.room.queued(id));
		h.clock.at(h.clock.now + 1000 / 60, watch);
	};
	h.clock.at(0, watch);
	h.run(5000);
	return { h, most };
}

const seatOf = (h: Harness, name: string): SeatId | null =>
	h.room.roster.find((r) => r.name === name)?.id ?? null;

/** What the room read for `seat`, tick by tick, from its first read. */
function readsOf(h: Harness, seat: SeatId) {
	const first = h.reads.findIndex((r) => r.has(seat));
	return { first, reads: h.reads.slice(first).map((r) => r.get(seat)) };
}

describe("the seat's queue and latch through the whole pipe table (#1558, spec section 4.3)", () => {
	it.each(TABLE)(
		'on %s, every press is read exactly once, records never go back, an empty queue repeats levels without presses, and every record is acknowledged',
		(_, pipe) => {
			const { h } = session(pipe, 11);
			const seat = seatOf(h, 'Steady')!;
			expect(seat).not.toBeNull();
			const { reads } = readsOf(h, seat);
			// One step a tick from the first, never two, never none.
			expect(reads.every((r) => r !== undefined)).toBe(true);
			const taken = reads.map((r) => r!.record.tick);
			for (let i = 1; i < taken.length; i++) expect(taken[i]).toBeGreaterThanOrEqual(taken[i - 1]!);
			const pressed = reads.flatMap((r) => r!.presses);
			expect(pressed.filter((p) => p === 'transform')).toHaveLength(3);
			expect(pressed.filter((p) => p === 'missile')).toHaveLength(1);
			expect(pressed).toHaveLength(4);
			// The queue ran dry long before the end: the last levels again, no presses.
			for (const r of reads.slice(-30)) {
				expect(r!.record.tick).toBe(STEADY_TICKS - 1);
				expect(r!.record.held.fire).toBe(true);
				expect(r!.record.presses).toEqual([]);
				expect(r!.presses).toEqual([]);
			}
			expect(h.room.acked(seat)).toBe(STEADY_TICKS - 1);
			expect(h.clients[0]!.unacked).toBe(0);
		}
	);

	it.each(TABLE)(
		'on %s, a client sending ten times too fast advances no faster, loses no press, and every record it sent is acknowledged',
		(_, pipe) => {
			const { h, most } = session(pipe, 23);
			const fast = seatOf(h, 'Fast')!;
			const steady = seatOf(h, 'Steady')!;
			const { first, reads } = readsOf(h, fast);
			// One record a tick, as the steady seat: ten times the records buys no extra step.
			expect(reads.every((r) => r !== undefined)).toBe(true);
			expect(reads).toHaveLength(h.reads.length - first);
			const fresh = new Set(reads.map((r) => r!.record.tick));
			expect(fresh.size).toBeLessThanOrEqual(reads.length);
			expect(fresh.size).toBeLessThan(FAST_FRAMES * FAST_EACH);
			expect(most.fast).toBeLessThanOrEqual(20);
			expect(steady).not.toBeNull();
			// Every press it made reaches the latch once, skipped record or not.
			const pressed = reads.flatMap((r) => r!.presses);
			expect([...pressed].sort()).toEqual([...FAST_PRESSED.values()].sort());
			expect(h.room.acked(fast)).toBe(FAST_FRAMES * FAST_EACH - 1);
			expect(h.clients[1]!.unacked).toBe(0);
		}
	);
});

describe('the room acknowledges and keeps late presses (#1558, spec section 4.3)', () => {
	it('a seat whose queue is kept at 7 advances one step a tick, its skipped presses read once and its skipped records acknowledged', () => {
		const room = createRoom();
		room.receive(1, hello());
		let next = 0;
		/** Every fourth record carries a launch. */
		const send = (n: number) => {
			const records = Array.from({ length: n }, () => {
				const t = next++;
				return toWire(record(t, { presses: t % 4 === 0 ? ['launch'] : [] }));
			});
			for (let i = 0; i < records.length; i += 6)
				room.receive(1, { kind: 'input', records: records.slice(i, i + 6), pose: null });
		};
		send(7);
		const taken: number[] = [];
		let launches = 0;
		for (let t = 0; t < 30; t++) {
			expect(room.queued(1)).toBe(7);
			const read = room.tick().reads.get(1)!;
			taken.push(read.record.tick);
			launches += read.presses.filter((p) => p === 'launch').length;
			send(7 - room.queued(1));
		}
		// One record a tick, each newer than the last: the long queue gave no extra step.
		expect(taken).toHaveLength(30);
		for (let i = 1; i < taken.length; i++) expect(taken[i]).toBeGreaterThan(taken[i - 1]!);
		// Every launch in a record read or skipped was read once: none waits, none doubled.
		const passed = taken.at(-1)!;
		expect(launches).toBe(Math.floor(passed / 4) + 1);
		expect(room.acked(1)).toBe(next - 1);
	});

	it('tells each seat on its snapshot the newest record it holds with every one before it', () => {
		const room = createRoom();
		room.receive(1, hello('Rick'));
		room.receive(2, hello('Lisa'));
		const acks = () => {
			const out = [room.tick(), room.tick(), room.tick()].flatMap((t) => t.out);
			return out
				.filter((o) => o.message.kind === 'snap')
				.map((o) => [o.to, (o.message as Extract<RoomDown, { kind: 'snap' }>).ack]);
		};
		const send = (conn: number, ticks: number[]) =>
			room.receive(conn, {
				kind: 'input',
				records: ticks.map((t) => toWire(record(t))),
				pose: null
			});
		expect(acks()).toEqual([
			[1, null],
			[2, null]
		]);
		send(1, [0, 1, 2]);
		send(1, [6, 7, 8]);
		send(2, [40, 41, 42]);
		expect(acks()).toEqual([
			[1, 2],
			[2, 42]
		]);
		expect(room.acked(1)).toBe(2);
		send(1, [3, 4, 5]);
		expect(acks()).toEqual([
			[1, 8],
			[2, 42]
		]);
	});

	it('gives a record that arrives after the room read past it to the latch: its presses once, its levels never', () => {
		const room = createRoom();
		room.receive(1, hello());
		const send = (ticks: number[], press: Press | null = null) =>
			room.receive(1, {
				kind: 'input',
				records: ticks.map((t) => toWire(record(t, { presses: press ? [press] : [], fire: true }))),
				pose: null
			});
		send([0, 1]);
		send([3, 4]);
		const taken = [1, 2, 3, 4].map(() => room.tick().reads.get(1)!.record.tick);
		expect(taken).toEqual([0, 1, 3, 4]);
		// Record 2 was lost on the way and repeated: the room has read past it.
		room.receive(1, {
			kind: 'input',
			records: [toWire(record(2, { presses: ['missile'] }))],
			pose: null
		});
		const late = room.tick().reads.get(1)!;
		expect(late.presses).toEqual(['missile']);
		expect(late.record.tick).toBe(4);
		expect(late.record.held.fire).toBe(true);
		// Repeated again: read once is once.
		send([2], 'missile');
		expect(room.tick().reads.get(1)!.presses).toEqual([]);
		expect(room.acked(1)).toBe(4);
	});
});

describe('the re-send of unacknowledged records (#1558, spec section 4.3)', () => {
	type Input = Extract<RoomUp, { kind: 'input' }>;
	const snap = (ack: number | null): RoomDown => ({
		kind: 'snap',
		data: encodeSnap({ tick: 3, players: [] }),
		ack
	});
	/** A client on a pipe with these options, and the messages that reach the room. */
	function rig(options: SimOptions) {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, options);
		const up: RoomUp[] = [];
		pipe.server.onMessage((m) => up.push(m));
		const client = createMpClient(pipe.client, { name: 'Rick' });
		const inputs = () => up.filter((m): m is Input => m.kind === 'input');
		const ticks = () => inputs().map((m) => m.records.map((r) => r.tick));
		return { clock, pipe, up, client, inputs, ticks };
	}

	it('the pipe says whether it can lose a message: a dropping pipe can, a late, jittery, stalling, duplicating or reordering one cannot', () => {
		const clock = createManualClock();
		const lossy = (o: SimOptions) => {
			const p = createSimTransport(clock, o);
			return [p.client.lossy, p.server.lossy];
		};
		expect(lossy({ drop: 0.02 })).toEqual([true, true]);
		expect(lossy({ lossy: true })).toEqual([true, true]);
		expect(lossy({})).toEqual([false, false]);
		expect(
			lossy({
				delay: 300,
				jitter: 90,
				reorder: true,
				duplicate: 0.1,
				stalls: [{ at: 0, ms: 500 }]
			})
		).toEqual([false, false]);
	});

	it('on a lossy pipe each message repeats the oldest records not acknowledged, and on a reliable one never', () => {
		const lossy = rig({ lossy: true });
		const reliable = rig({});
		for (const r of [lossy, reliable]) {
			for (let t = 0; t < 9; t++) r.client.send(record(t), line(0, t));
			r.clock.advance(0);
			r.pipe.server.send(snap(4));
			r.clock.advance(0);
			for (let t = 9; t < 12; t++) r.client.send(record(t), line(0, t));
			r.clock.advance(0);
		}
		expect(lossy.ticks()).toEqual([
			[0, 1, 2],
			[0, 1, 2, 3, 4, 5],
			[0, 1, 2, 6, 7, 8],
			[5, 6, 7, 9, 10, 11]
		]);
		expect(lossy.client.unacked).toBe(7);
		expect(reliable.ticks()).toEqual([
			[0, 1, 2],
			[3, 4, 5],
			[6, 7, 8],
			[9, 10, 11]
		]);
		expect(reliable.client.unacked).toBe(7);
		// A keep-alive is a message too: on a lossy pipe it carries the repeats.
		for (const r of [lossy, reliable]) {
			r.pipe.server.send(snap(10));
			r.clock.advance(0);
			r.client.keepAlive();
			r.clock.advance(0);
		}
		expect(lossy.ticks().at(-1)).toEqual([11]);
		expect(reliable.ticks().at(-1)).toEqual([]);
		expect(lossy.client.unacked).toBe(1);
	});

	it('after a reconnect the unacknowledged records are sent again once, on a reliable pipe', () => {
		const r = rig({});
		for (let t = 0; t < 7; t++) r.client.send(record(t), line(0, t));
		r.clock.advance(0);
		r.pipe.server.send({
			kind: 'welcome',
			v: MP_VERSION,
			you: 1,
			tick: 0,
			roster: [{ id: 1, name: 'Rick', colour: '#d8322c' }],
			seed: null
		});
		r.pipe.server.send(snap(1));
		r.clock.advance(0);
		// The room let the seat go, then seats it again.
		r.pipe.server.send({ kind: 'refused', why: 'gone' });
		r.clock.advance(0);
		expect(r.up.at(-1)).toEqual(hello('Rick'));
		const welcome: RoomDown = {
			kind: 'welcome',
			v: MP_VERSION,
			you: 2,
			tick: 40,
			roster: [{ id: 2, name: 'Rick', colour: '#d8322c' }],
			seed: null
		};
		r.pipe.server.send(welcome);
		r.clock.advance(0);
		for (let t = 7; t < 9; t++) r.client.send(record(t), line(0, t));
		// A second welcome (a hello answered twice) repeats nothing.
		r.pipe.server.send(welcome);
		r.clock.advance(0);
		for (let t = 9; t < 12; t++) r.client.send(record(t), line(0, t));
		r.clock.advance(0);
		expect(r.ticks()).toEqual([
			[0, 1, 2],
			[3, 4, 5],
			[2, 3, 4, 5],
			[6, 7, 8],
			[9, 10, 11]
		]);
		const again = r.inputs()[2]!;
		expect(again.pose).toEqual(line(0, 6));
		expect(r.client.unacked).toBe(10);
	});
});
