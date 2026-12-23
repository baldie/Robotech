import { describe, expect, it } from 'vitest';
import { createManualClock } from './clock';
import { createHarness } from './harness';
import { createSimTransport, type SimOptions } from './sim';
import type { RoomUp, WireRecord } from './messages';

/** A record of empty hands at `tick`. */
const still = (tick: number): WireRecord => ({
	tick,
	presses: [],
	stick: null,
	held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
});

/** Sends `count` numbered messages at 1 ms apart from t = 0; returns what arrived, with when. */
function session(options: SimOptions, count = 200, runFor = 2000) {
	const clock = createManualClock();
	const pipe = createSimTransport<{ n: number }, never>(clock, options);
	const got: { n: number; at: number }[] = [];
	pipe.server.onMessage((m) => got.push({ n: m.n, at: clock.now }));
	for (let n = 0; n < count; n++) clock.at(n, () => pipe.client.send({ n }));
	clock.advance(runFor);
	return got;
}

describe('the manual clock (#1556, spec section 11)', () => {
	it('starts at zero and moves only when advanced', () => {
		const clock = createManualClock();
		expect(clock.now).toBe(0);
		clock.advance(16);
		clock.advance(4);
		expect(clock.now).toBe(20);
	});

	it('runs each timer at its own time, earliest first, ties in the order set', () => {
		const clock = createManualClock();
		const seen: string[] = [];
		clock.at(30, () => seen.push(`c@${clock.now}`));
		clock.at(10, () => seen.push(`a@${clock.now}`));
		clock.at(10, () => seen.push(`b@${clock.now}`));
		clock.at(50, () => seen.push('late'));
		clock.advance(40);
		expect(seen).toEqual(['a@10', 'b@10', 'c@30']);
		expect(clock.now).toBe(40);
	});

	it('runs a timer a timer sets inside the window, and a past one on the next advance', () => {
		const clock = createManualClock();
		const seen: number[] = [];
		clock.at(5, () => clock.at(clock.now + 5, () => seen.push(clock.now)));
		clock.advance(20);
		clock.at(3, () => seen.push(clock.now));
		clock.advance(0);
		expect(seen).toEqual([10, 20]);
	});
});

describe('the simulated pipe delivers by its options and its seed (#1556)', () => {
	it('delivers after the delay and not before, as a copy', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<{ v: number[] }, never>(clock, { delay: 50 });
		const got: { v: number[] }[] = [];
		pipe.server.onMessage((m) => got.push(m));
		const sent = { v: [1, 2] };
		pipe.client.send(sent);
		clock.advance(49);
		expect(got).toEqual([]);
		clock.advance(1);
		expect(got).toEqual([{ v: [1, 2] }]);
		expect(got[0]).not.toBe(sent);
	});

	it('carries both ways', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<string, string>(clock, { delay: 10 });
		const up: string[] = [];
		const down: string[] = [];
		pipe.server.onMessage((m) => up.push(m));
		pipe.client.onMessage((m) => down.push(m));
		pipe.client.send('hello');
		pipe.server.send('welcome');
		clock.advance(10);
		expect([up, down]).toEqual([['hello'], ['welcome']]);
	});

	it('keeps order under jitter unless told to reorder', () => {
		const ordered = session({ delay: 100, jitter: 40 }).map((g) => g.n);
		expect(ordered).toEqual([...ordered].sort((a, b) => a - b));
		expect(ordered).toHaveLength(200);
		const shuffled = session({ delay: 100, jitter: 40, reorder: true }).map((g) => g.n);
		expect(shuffled).not.toEqual([...shuffled].sort((a, b) => a - b));
		expect([...shuffled].sort((a, b) => a - b)).toEqual(ordered);
	});

	it('repeats itself on a seed and differs on another', () => {
		const a = session({ delay: 100, jitter: 40, drop: 0.1, seed: 7 });
		expect(session({ delay: 100, jitter: 40, drop: 0.1, seed: 7 })).toEqual(a);
		expect(session({ delay: 100, jitter: 40, drop: 0.1, seed: 8 })).not.toEqual(a);
	});

	it('drops about the share asked, and duplicates about the share asked', () => {
		const dropped = 1000 - session({ drop: 0.1, seed: 3 }, 1000).length;
		expect(dropped).toBeGreaterThan(60);
		expect(dropped).toBeLessThan(140);
		const twice = session({ duplicate: 0.1, seed: 3 }, 1000).length - 1000;
		expect(twice).toBeGreaterThan(60);
		expect(twice).toBeLessThan(140);
	});

	it('holds everything through a stall, then delivers it in a burst at its end, in order', () => {
		const got = session({ delay: 20, stalls: [{ at: 50, ms: 300 }] }, 200);
		const during = got.filter((g) => g.at >= 50 && g.at < 350);
		expect(during).toEqual([]);
		const burst = got.filter((g) => g.at === 350).map((g) => g.n);
		expect(burst).toEqual(Array.from({ length: 300 }, (_, i) => i + 30).filter((n) => n < 200));
		expect(got.map((g) => g.n)).toEqual(Array.from({ length: 200 }, (_, i) => i));
	});

	it('goes down for good at a hard disconnect: nothing more arrives, both ends hear it', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<number, number>(clock, { delay: 10, disconnectAt: 100 });
		const got: number[] = [];
		const closed: string[] = [];
		pipe.server.onMessage((m) => got.push(m));
		pipe.client.onClose(() => closed.push('client'));
		pipe.server.onClose(() => closed.push('server'));
		for (let t = 0; t < 200; t += 20) clock.at(t, () => pipe.client.send(t));
		clock.advance(300);
		expect(got).toEqual([0, 20, 40, 60, 80]);
		expect(closed.sort()).toEqual(['client', 'server']);
		expect(pipe.client.open).toBe(false);
	});
});

describe('the harness: one room, N clients, one manual clock (#1556)', () => {
	const input = (records: WireRecord[]): RoomUp => ({ kind: 'input', records, pose: null });

	it('hosted, ticks the room 60 times a second from the clock, whatever its clients send', () => {
		const h = createHarness({
			players: 2,
			clock: 'host',
			pipes: { delay: 150, stalls: [{ at: 100, ms: 500 }] }
		});
		h.run(1000);
		expect(h.ticks).toBe(60);
		expect(h.clock.now).toBe(1000);
		h.run(500);
		expect(h.ticks).toBe(90);
	});

	it('client-clocked, ticks the room once per record its client sends, when it arrives', () => {
		const h = createHarness({ players: 1, clock: 'client', pipes: { delay: 50 } });
		const link = h.links[0]!;
		h.clock.at(0, () => link.send(input([still(0), still(1)])));
		h.clock.at(10, () => link.send(input([still(2), still(3), still(4)])));
		h.clock.at(20, () => link.send(input([still(5)])));
		h.run(49);
		expect(h.ticks).toBe(0);
		h.run(1);
		expect(h.ticks).toBe(2);
		h.run(1000);
		expect(h.ticks).toBe(6);
	});
});
