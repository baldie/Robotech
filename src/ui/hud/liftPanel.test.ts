import { describe, expect, it } from 'vitest';
import {
	MAX_ROWS,
	moveHighlight,
	padPress,
	panelColumns,
	panelOrder,
	settleTyped,
	TYPE_MS,
	typeDigit
} from './liftPanel';

const labels = (n: number, roof = true) => [
	...Array.from({ length: n }, (_, i) => String(i + 1)),
	...(roof ? ['R'] : [])
];

describe('the lift panel (#465)', () => {
	it('keeps to a phone’s rows, spreading the tallest towers across columns', () => {
		for (const n of [4, 7, 12, 25, 44]) {
			const cols = panelColumns(n);
			expect(Math.ceil(n / cols)).toBeLessThanOrEqual(MAX_ROWS);
			expect(cols).toBeGreaterThanOrEqual(2);
		}
	});

	it('lays the street out at the bottom and the roof at the top, as a lift’s panel', () => {
		// 1..5 and R, two across: [5, R] / [3, 4] / [1, 2].
		expect(panelOrder(6, 2)).toEqual([4, 5, 2, 3, 0, 1]);
		// A short top row is the highest floors'.
		expect(panelOrder(5, 2)).toEqual([4, 2, 3, 0, 1]);
		expect(new Set(panelOrder(44, 8)).size).toBe(44);
	});

	it('rides on one digit where no floor’s number goes on from it, and 0 is the roof', () => {
		const l = labels(8);
		expect(typeDigit(l, null, '3', 0)).toEqual({ go: 2, typed: null });
		expect(typeDigit(l, null, '0', 0)).toEqual({ go: 8, typed: null });
		// No roof: 0 is the top floor.
		expect(typeDigit(labels(8, false), null, '0', 0).go).toBe(7);
		// A number with no floor does nothing.
		expect(typeDigit(l, null, '9', 0)).toEqual({ go: -1, typed: null });
	});

	it('waits for a second digit where the number could go on, and takes the first alone after', () => {
		const l = labels(23);
		const first = typeDigit(l, null, '1', 1000);
		expect(first.go).toBe(-1);
		expect(first.typed).toEqual({ text: '1', at: 1000 });
		// 1 then 7: the seventeenth.
		expect(typeDigit(l, first.typed, '7', 1200).go).toBe(16);
		// 1, then nothing: the first, once the wait is up.
		expect(settleTyped(l, first.typed, 1000 + TYPE_MS / 2)).toBe(-1);
		expect(settleTyped(l, first.typed, 1001 + TYPE_MS)).toBe(0);
		// 1, then 7 too late: the seventh.
		expect(typeDigit(l, first.typed, '7', 1001 + TYPE_MS).go).toBe(6);
		// 2 then 9: no 29th, so the 9 starts again on its own: the ninth.
		const two = typeDigit(l, null, '2', 0);
		expect(typeDigit(l, two.typed, '9', 100).go).toBe(8);
	});
});

describe('the lift panel on a gamepad (#517)', () => {
	// 1..5 and R, two across: [5, R] / [3, 4] / [1, 2].
	it('moves the highlight across the panel as it is laid out, stopping at its edges', () => {
		expect(moveHighlight(0, 6, 2, 'up')).toBe(2);
		expect(moveHighlight(2, 6, 2, 'up')).toBe(4);
		expect(moveHighlight(4, 6, 2, 'up')).toBe(4);
		expect(moveHighlight(5, 6, 2, 'down')).toBe(3);
		expect(moveHighlight(1, 6, 2, 'down')).toBe(1);
		expect(moveHighlight(0, 6, 2, 'right')).toBe(1);
		expect(moveHighlight(1, 6, 2, 'right')).toBe(1);
		expect(moveHighlight(3, 6, 2, 'left')).toBe(2);
		expect(moveHighlight(2, 6, 2, 'left')).toBe(2);
	});

	it('goes up into a short top row at its last button, and never off its end', () => {
		// 1..4 and R, two across: [R] / [3, 4] / [1, 2].
		expect(moveHighlight(3, 5, 2, 'up')).toBe(4);
		expect(moveHighlight(2, 5, 2, 'up')).toBe(4);
		expect(moveHighlight(4, 5, 2, 'right')).toBe(4);
		expect(moveHighlight(4, 5, 2, 'down')).toBe(2);
	});

	it('takes the pad on a d-pad press, from the floor the pilot is on', () => {
		const n = 6;
		expect(padPress(n, 2, 2, null, 'up')).toEqual({ highlight: 4, go: -1, close: false });
		expect(padPress(n, 2, 2, null, 'left')).toEqual({ highlight: 2, go: -1, close: false });
	});

	it('leaves A and B to the pilot until the panel has the pad', () => {
		// A sprints and B gets back in, where the panel is only on show.
		expect(padPress(6, 2, 2, null, 'confirm')).toEqual({ highlight: null, go: -1, close: false });
		expect(padPress(6, 2, 2, null, 'back')).toEqual({ highlight: null, go: -1, close: false });
	});

	it('rides to the highlighted floor on A, and puts the panel away on B', () => {
		expect(padPress(6, 2, 2, 5, 'confirm')).toEqual({ highlight: 5, go: 5, close: false });
		// A on the floor the pilot is on does nothing, as a tap there does nothing.
		expect(padPress(6, 2, 2, 2, 'confirm')).toEqual({ highlight: 2, go: -1, close: false });
		expect(padPress(6, 2, 2, 5, 'back')).toEqual({ highlight: null, go: -1, close: true });
		expect(padPress(6, 2, 2, 5, 'down')).toEqual({ highlight: 3, go: -1, close: false });
	});
});
