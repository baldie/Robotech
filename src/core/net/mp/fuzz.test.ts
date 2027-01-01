import { describe, expect, it } from 'vitest';
import { createMpClient } from './client';
import { createManualClock } from './clock';
import { malformedDown, malformedUp, wellFormedDown, wellFormedUp } from './fuzz';
import { MP_VERSION, type RoomDown, type RoomUp } from './messages';
import { createRoom } from './room';
import { record } from './script.checks';
import { createSimTransport } from './sim';
import { decodeSnap } from './snap';
import { isRoomDown, isRoomUp, toWire } from './wire';

/** Thousands, as the spec asks, and still well inside the edit loop's few seconds. */
const MANY = 3000;

/** Every key and value anywhere in `x`, own keys only, for counting what the fuzzer reached. */
function keysOf(x: unknown, out = new Set<string>()): Set<string> {
	if (typeof x !== 'object' || x === null) return out;
	for (const k of Object.keys(x)) {
		out.add(k);
		keysOf((x as Record<string, unknown>)[k], out);
	}
	return out;
}

describe('the seeded message fuzzer (#1558, spec section 11)', () => {
	it('makes good messages that pass the door, every kind of them, the same on a seed', () => {
		const up = wellFormedUp(4, 500);
		const down = wellFormedDown(4, 500);
		expect(up).toHaveLength(500);
		expect(down).toHaveLength(500);
		expect(up.every(isRoomUp)).toBe(true);
		expect(down.every(isRoomDown)).toBe(true);
		expect(new Set(up.map((m) => m.kind))).toEqual(
			new Set(['hello', 'input', 'bye', 'me', 'loaded', 'here', 'start'])
		);
		expect(new Set(down.map((m) => m.kind))).toEqual(
			new Set(['welcome', 'refused', 'roster', 'snap', 'lobby'])
		);
		expect(wellFormedUp(4, 500)).toEqual(up);
	});

	it('makes thousands of malformed messages, varied, the same on a seed and different on another', () => {
		const one = malformedUp(9, MANY);
		expect(one).toHaveLength(MANY);
		expect(malformedUp(9, MANY)).toEqual(one);
		expect(malformedUp(10, MANY)).not.toEqual(one);
		const distinct = new Set(one.map((m) => JSON.stringify(m) ?? String(m)));
		expect(distinct.size).toBeGreaterThan(MANY * 0.8);
		// It reaches deep: the stick, the foot, the aim and the pose are all broken somewhere.
		const reached = keysOf(one);
		for (const k of ['records', 'stick', 'intent', 'foot', 'ground', 'aim', 'pose', 'qw'])
			expect(reached.has(k), k).toBe(true);
		expect(malformedDown(9, MANY)).toHaveLength(MANY);
	});
});

describe('the door against the fuzzer (#1558, spec section 4.4)', () => {
	it('refuses every malformed client message and every malformed room message, throwing on none', () => {
		const up = malformedUp(1, MANY);
		const down = malformedDown(1, MANY);
		expect(up).toHaveLength(MANY);
		expect(down).toHaveLength(MANY);
		const passedUp: unknown[] = [];
		const passedDown: unknown[] = [];
		for (const m of up) {
			let ok = true;
			expect(() => (ok = isRoomUp(m))).not.toThrow();
			if (ok) passedUp.push(m);
		}
		for (const m of down) {
			let ok = true;
			expect(() => (ok = isRoomDown(m))).not.toThrow();
			if (ok) passedDown.push(m);
		}
		expect(passedUp).toEqual([]);
		expect(passedDown).toEqual([]);
	});

	it('a renamed field is refused: a key named for the object prototype is no field', () => {
		const counts = malformedUp(2, MANY).filter((m) => {
			const k = keysOf(m);
			return ['constructor', 'toString', '__proto__', 'valueOf'].some((p) => k.has(p));
		});
		expect(counts.length).toBeGreaterThan(20);
		for (const m of counts) expect(() => isRoomUp(m)).not.toThrow();
		expect(counts.filter((m) => isRoomUp(m))).toEqual([]);
	});

	it('none reaches a step: a seated room takes no record and seats no one, and still takes a good one after', () => {
		const room = createRoom();
		room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'Rick' });
		const messages = malformedUp(3, MANY);
		expect(messages).toHaveLength(MANY);
		const answered: unknown[] = [];
		for (const [i, m] of messages.entries()) {
			// Half from the seated connection, half from one with no seat.
			const conn = i % 2 === 0 ? 1 : 2;
			expect(() => answered.push(...room.receive(conn, m))).not.toThrow();
		}
		expect(answered).toEqual([]);
		expect(room.roster.map((r) => r.id)).toEqual([1]);
		expect(room.queued(1)).toBe(0);
		let reads = 0;
		for (let t = 0; t < 10; t++) {
			let size = 0;
			expect(() => (size = room.tick().reads.size)).not.toThrow();
			reads += size;
		}
		expect(reads).toBe(0);
		const good: RoomUp = { kind: 'input', records: [toWire(record(0))], pose: null };
		room.receive(1, good);
		expect(room.tick().reads.get(1)?.record.tick).toBe(0);
	});

	it('a client fed thousands of malformed room messages throws on none and keeps nothing of them', () => {
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock);
		const client = createMpClient(pipe.client, { name: 'Rick' });
		const messages = malformedDown(5, MANY);
		expect(messages).toHaveLength(MANY);
		for (const m of messages) pipe.server.send(m as RoomDown);
		expect(() => clock.advance(0)).not.toThrow();
		expect(client.you).toBeNull();
		expect(client.roster).toEqual([]);
		expect(client.refused).toBeNull();
		expect(client.remotes(1e9)).toEqual([]);
		// The packed snapshots the fuzzer broke unpack to nothing, without throwing.
		for (const m of messages) {
			const data = (m as { data?: unknown } | null)?.data;
			if (!Array.isArray(data) || !data.every((n) => typeof n === 'number')) continue;
			expect(() => decodeSnap(data)).not.toThrow();
		}
	});
});
