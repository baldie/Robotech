import { describe, expect, it } from 'vitest';
import type { RunInput } from '../run';
import { HOLD_MS, createButton, pressFill, timedInput, type PressTimers } from './tapHold';

/** A device's button and the run's timer over it (#2430), read between steps as well as on them. */
function createTapHold() {
	const button = createButton();
	let left: PressTimers | undefined;
	const tick = <T>(dtMs: number, read: (input: RunInput) => T): T => {
		const input = {
			transformDown: () => button.pressed,
			transformUp: () => button.consumeUp()
		} as unknown as RunInput;
		const timed = timedInput(left, input, dtMs, false);
		const out = read(timed.input);
		left = timed.left();
		return out;
	};
	return {
		down: button.down,
		up: button.up,
		clear: button.clear,
		step: (dtMs: number) => tick(dtMs, () => {}),
		consumeTap: () => tick(0, (i) => i.transform!()),
		consumeHold: () => tick(0, (i) => i.hold!()),
		get pressed() {
			return button.pressed;
		},
		get progress() {
			tick(0, () => {});
			return pressFill(left?.transform);
		}
	};
}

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

describe("the hold chip's own press (#1480)", () => {
	it('a hold-only source let go early is nothing: no tap, no hold', () => {
		const b = createTapHold();
		b.down('chip', { holdOnly: true });
		b.step(HOLD_MS - 50);
		b.up('chip');
		expect(b.consumeTap()).toBe(false);
		expect(b.consumeHold()).toBe(false);
	});

	it('a hold-only source kept down is the hold', () => {
		const b = createTapHold();
		b.down('chip', { holdOnly: true });
		b.step(HOLD_MS);
		expect(b.consumeHold()).toBe(true);
		b.up('chip');
		expect(b.consumeTap()).toBe(false);
	});

	it('a plain source in the same press still taps', () => {
		const b = createTapHold();
		b.down('key');
		b.down('chip', { holdOnly: true });
		b.up('chip');
		b.up('key');
		expect(b.consumeTap()).toBe(true);
	});

	it('the progress fills from 0 to 1 over the hold, and empties on release', () => {
		const b = createTapHold();
		expect(b.progress).toBe(0);
		b.down('chip', { holdOnly: true });
		b.step(HOLD_MS / 2);
		expect(b.progress).toBeCloseTo(0.5);
		b.step(HOLD_MS);
		expect(b.progress).toBe(1);
		b.up('chip');
		expect(b.progress).toBe(0);
	});
});
