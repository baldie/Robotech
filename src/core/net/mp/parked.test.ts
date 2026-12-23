import { describe, expect, it } from 'vitest';
import { walked } from './bytes';
import { NET_VERSION } from '../messages';
import { createHarness } from './harness';
import type { ParkedCraft, Pose } from './messages';
import {
	createParkedMemory,
	createParkedSender,
	packParked,
	sameParked,
	withoutParked
} from './parked';

const walk = (tick: number): Pose => walked(0, tick);
const inSeat = (tick: number): Pose => ({ ...withoutParked(walk(tick)), body: 'craft' });

describe('the parked craft rides the wire only when it changes (#1758)', () => {
	it('packs a parked craft to the millimetre and a ten-thousandth of a turn', () => {
		const k = walk(0).parked!;
		const packed = packParked(k);
		expect(packed.form).toBe(k.form);
		for (const key of ['x', 'y', 'z'] as const) {
			expect(Math.abs(packed[key] - k[key])).toBeLessThanOrEqual(0.0005);
			expect(String(packed[key]).split('.')[1]?.length ?? 0).toBeLessThanOrEqual(3);
		}
		for (const key of ['qx', 'qy', 'qz', 'qw', 'progress', 'stand'] as const)
			expect(Math.abs(packed[key] - k[key])).toBeLessThanOrEqual(0.00005);
		expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(k).length * 0.7);
	});

	it('sends it the first time, then only when it changes or is due again', () => {
		const sender = createParkedSender();
		expect(sender.wire(walk(0), false).parked).toEqual(packParked(walk(0).parked!));
		expect(sender.wire(walk(1), false)).not.toHaveProperty('parked');
		expect(sender.wire(walk(2), false)).not.toHaveProperty('parked');
		expect(sender.wire(walk(3), true).parked).toBeDefined();
		const moved: ParkedCraft = { ...walk(4).parked!, x: 12 };
		expect(sender.wire({ ...walk(4), parked: moved }, false).parked?.x).toBe(12);
		expect(sender.wire({ ...walk(5), parked: moved }, false)).not.toHaveProperty('parked');
		// Back in the seat: nothing parked, and the next time out sends it again.
		expect(sender.wire(inSeat(6), false)).not.toHaveProperty('parked');
		expect(sender.wire({ ...walk(7), parked: moved }, false).parked).toBeDefined();
		sender.reset();
		expect(sender.wire({ ...walk(8), parked: moved }, false).parked).toBeDefined();
	});

	it('fills a pilot pose that came without it with the last one heard, per sender', () => {
		const memory = createParkedMemory<number>();
		const k = walk(0).parked!;
		expect(memory.fill(1, withoutParked(walk(0)))).not.toHaveProperty('parked');
		expect(memory.fill(1, walk(1)).parked).toEqual(k);
		expect(memory.fill(1, withoutParked(walk(2))).parked).toEqual(k);
		expect(memory.fill(2, withoutParked(walk(2)))).not.toHaveProperty('parked');
		// In the seat: nothing parked, and forgotten.
		expect(memory.fill(1, inSeat(3))).not.toHaveProperty('parked');
		expect(memory.fill(1, withoutParked(walk(4)))).not.toHaveProperty('parked');
		memory.fill(2, walk(5));
		memory.forget(2);
		expect(memory.fill(2, withoutParked(walk(6)))).not.toHaveProperty('parked');
	});

	it('compares parked crafts number for number', () => {
		const k = walk(0).parked!;
		expect(sameParked(k, { ...k })).toBe(true);
		expect(sameParked(k, { ...k, qw: k.qw + 1e-9 })).toBe(false);
		expect(sameParked(null, undefined)).toBe(true);
		expect(sameParked(k, null)).toBe(false);
	});

	it('another page sees the parked craft on every pose, though few carry it, and none once back in', () => {
		let seated = false;
		const h = createHarness({
			players: 2,
			clock: 'host',
			script: (i, tick) => {
				if (i === 1) return null;
				const pose = seated ? { ...inSeat(tick), tick } : walk(tick);
				return { record: { v: NET_VERSION, tick, presses: [], stick: null, held: heldNone }, pose };
			}
		});
		let carried = 0;
		let snaps = 0;
		h.links[1]!.onMessage((m) => {
			if (m.kind !== 'snap') return;
			snaps++;
			// A seat with a parked craft: a parked flag of 1 (core/net/mp/snap).
			if (m.data.length > 2 + 15) carried++;
		});
		h.run(200);
		const packed = packParked(walk(0).parked!);
		expect(h.clients[1]!.latest(1)?.parked).toEqual(packed);
		h.run(2000);
		expect(h.clients[1]!.latest(1)?.parked).toEqual(packed);
		expect(h.clients[1]!.remotes(h.clock.now)[0]?.pose.parked).toEqual(packed);
		expect(carried).toBeGreaterThan(1);
		expect(carried).toBeLessThan(snaps / 5);
		seated = true;
		h.run(500);
		expect(h.clients[1]!.latest(1)?.body).toBe('craft');
		expect(h.clients[1]!.latest(1)).not.toHaveProperty('parked');
	});
});

const heldNone = { fire: false, transformDown: false, exitDown: false, look: 0, aim: null };
