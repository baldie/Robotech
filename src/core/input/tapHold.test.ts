import { describe, expect, it } from 'vitest';
import { HOLD_MS, createTapHold } from './tapHold';

describe('the tap and the hold (#315)', () => {
	it('a short press is a tap, on release', () => {
		const b = createTapHold();
		b.down('key');
		b.step(100);
		expect(b.consumeTap()).toBe(false);
		b.up('key');
		expect(b.consumeTap()).toBe(true);
		expect(b.consumeTap()).toBe(false);
		expect(b.consumeHold()).toBe(false);
	});

	it('a long press is a hold, fired at the threshold with the key still down', () => {
		const b = createTapHold();
		b.down('key');
		b.step(HOLD_MS - 1);
		expect(b.consumeHold()).toBe(false);
		b.step(1);
		expect(b.consumeHold()).toBe(true);
		expect(b.consumeHold()).toBe(false);
		b.step(2000);
		expect(b.consumeHold()).toBe(false);
		b.up('key');
		expect(b.consumeTap()).toBe(false);
	});

	it('a press with no time passing is still a tap', () => {
		const b = createTapHold();
		b.down('key');
		b.up('key');
		expect(b.consumeTap()).toBe(true);
	});

	it('key repeats and a second source share the one press', () => {
		const b = createTapHold();
		b.down('key');
		b.down('key');
		b.down('pad');
		b.up('key');
		expect(b.consumeTap()).toBe(false);
		expect(b.pressed).toBe(true);
		b.up('pad');
		expect(b.consumeTap()).toBe(true);
		expect(b.pressed).toBe(false);
	});

	it('time does not pass while nothing is down, and clear drops a press', () => {
		const b = createTapHold();
		b.step(5000);
		b.down('key');
		b.step(HOLD_MS - 1);
		expect(b.consumeHold()).toBe(false);
		b.clear();
		b.step(5000);
		b.up('key');
		expect(b.consumeHold()).toBe(false);
		expect(b.consumeTap()).toBe(false);
	});

	it('sits in the 0.3 to 0.4 s band', () => {
		expect(HOLD_MS).toBeGreaterThanOrEqual(300);
		expect(HOLD_MS).toBeLessThanOrEqual(400);
	});
});
