import { describe, expect, it } from 'vitest';
import type { RoomUp, WireRecord } from './messages';
import { snapBytes, upBytesPerSecond, wireBytes, withRepeats } from './bytes';

/**
 * The room's byte budgets (#1559; spec section 11 rule 6, "bytes and counts
 * are tests"). Each is the first measurement (2026-12-16, the relay of phase
 * 1a, JSON on the wire) plus 10%, as the first-play budget takes its own.
 * Loosen one only in a PR that says why; tighten it when the bytes come down.
 * The spec's goal by phase 8 is 10 KB/s down and 3 KB/s up per client at 8.
 */
const BUDGET = {
	/**
	 * A snapshot for 2 seats: 312 bytes measured; 344 by #2216, the budget's
	 * edge; 348 once each seat packs its legs' planted stance (#2244), plus 10%.
	 */
	snap2: 383,
	/** A snapshot for 8 seats: 1,174 bytes measured. */
	snap8: 1292,
	/** Up, a second, one client on an ordered, reliable pipe: 24,351 bytes measured. */
	up: 26786,
	/** Up, a second, one client on a lossy pipe with nothing acknowledged: 44,003 bytes measured. */
	upRepeats: 48404,
	/**
	 * Up, a second, one client on foot (#1758) on an ordered, reliable pipe:
	 * 30,767 bytes measured with nothing parked, the pose as it was before
	 * #1737. Its own budget, not `up`'s: a record on foot carries the foot
	 * stick as well as the flight stick, more bytes before any parked craft.
	 */
	upFoot: 33843,
	/** Up, a second, one client on foot on a lossy pipe: 55,164 bytes measured with nothing parked (#1758). */
	upFootRepeats: 60680,
	/**
	 * What the parked craft (#1737) may add to a second of one client's up
	 * bytes (#1758). It stands still, so it rides a pose only when it changes
	 * and now and then for a lost message: every pose would be about 3,900.
	 */
	parkedUp: 300
};

const still = (tick: number): WireRecord => ({
	tick,
	presses: [],
	stick: null,
	held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
});

describe('the room stays inside its byte budgets (#1559, spec section 11 rule 6)', () => {
	it('counts a message as its JSON in UTF-8 bytes', () => {
		expect(wireBytes({ name: 'é' })).toBe(13);
		expect(wireBytes({ kind: 'bye' })).toBe(14);
	});

	it('a snapshot for 2 seats stays inside its budget', () => {
		const bytes = snapBytes(2);
		expect(bytes).toBeGreaterThan(0);
		expect(bytes).toBeLessThanOrEqual(BUDGET.snap2);
	});

	it('a snapshot for 8 seats stays inside its budget', () => {
		const bytes = snapBytes(8);
		expect(bytes).toBeGreaterThan(0);
		expect(bytes).toBeLessThanOrEqual(BUDGET.snap8);
	});

	it('a snapshot measures every seat: 8 cost more than 2', () => {
		expect(snapBytes(8)).toBeGreaterThan(snapBytes(2) * 3);
	});

	it('up bytes a second per client stay inside the budget without the repeats', () => {
		const bytes = upBytesPerSecond({ repeats: false });
		expect(bytes).toBeGreaterThan(0);
		expect(bytes).toBeLessThanOrEqual(BUDGET.up);
	});

	it('up bytes a second per client stay inside the budget with the repeats', () => {
		const bytes = upBytesPerSecond({ repeats: true });
		expect(bytes).toBeGreaterThan(0);
		expect(bytes).toBeLessThanOrEqual(BUDGET.upRepeats);
	});

	it('the repeats cost bytes: a lossy pipe sends more than a reliable one', () => {
		expect(upBytesPerSecond({ repeats: true })).toBeGreaterThan(
			upBytesPerSecond({ repeats: false }) * 1.5
		);
	});

	it('a snapshot for 2 seats on foot, each craft parked, stays inside its budget (#1758)', () => {
		expect(snapBytes(2, 'walking')).toBeLessThanOrEqual(BUDGET.snap2);
	});

	it('a snapshot for 8 seats on foot, each craft parked, stays inside its budget (#1758)', () => {
		const bytes = snapBytes(8, 'walking');
		expect(bytes).toBeGreaterThan(snapBytes(2, 'walking') * 3);
		expect(bytes).toBeLessThanOrEqual(BUDGET.snap8);
	});

	it('up bytes a second on foot stay inside the budget, with and without the repeats (#1758)', () => {
		expect(upBytesPerSecond({ repeats: false, doing: 'walking' })).toBeLessThanOrEqual(
			BUDGET.upFoot
		);
		expect(upBytesPerSecond({ repeats: true, doing: 'walking' })).toBeLessThanOrEqual(
			BUDGET.upFootRepeats
		);
	});

	it('the parked craft costs the up pipe little: it stands still (#1758)', () => {
		for (const repeats of [false, true]) {
			const parked = upBytesPerSecond({ repeats, doing: 'walking' });
			const none = upBytesPerSecond({ repeats, doing: 'walking, nothing parked' });
			expect(parked).toBeGreaterThan(none);
			expect(parked - none).toBeLessThanOrEqual(BUDGET.parkedUp);
		}
	});

	it('a repeat fills a message to the most it holds with the records before it', () => {
		const sent: RoomUp[] = [
			{ kind: 'hello', v: 1, name: 'A' },
			{ kind: 'input', records: [still(0), still(1), still(2)], pose: null },
			{ kind: 'input', records: [still(3), still(4), still(5)], pose: null },
			{ kind: 'input', records: [still(6), still(7), still(8)], pose: null }
		];
		const ticks = withRepeats(sent).map((m) =>
			m.kind === 'input' ? m.records.map((r) => r.tick) : m.kind
		);
		expect(ticks).toEqual(['hello', [0, 1, 2], [0, 1, 2, 3, 4, 5], [3, 4, 5, 6, 7, 8]]);
	});
});
