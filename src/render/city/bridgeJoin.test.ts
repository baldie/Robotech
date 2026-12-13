import { describe, expect, it } from 'vitest';
import { CUT_INSET, doorCutBox, inCut } from '../../core/city/doorCut';
import { bridgeJoinChecks } from './bridgeJoin.checks';

describe('the cut an open door makes (#1250)', () => {
	const box = doorCutBox({ a: [10, -400], b: [18, -400], y0: 32, y1: 35.4 });

	it('stands a hair inside the doorway, so the frame and the deck on its edges stay whole', () => {
		expect(box.halfWidth).toBeCloseTo(4 - CUT_INSET, 9);
		expect(box.halfHeight).toBeCloseTo(1.7 - CUT_INSET, 9);
		// The jamb's inside face, the deck's top and the lintel's underside: drawn.
		expect(inCut(box, [10, 33, -399.9])).toBe(false);
		expect(inCut(box, [18, 33, -399.9])).toBe(false);
		expect(inCut(box, [14, 32, -399.9])).toBe(false);
		expect(inCut(box, [14, 35.4, -399.9])).toBe(false);
		// The wall in the doorway: cut.
		expect(inCut(box, [14, 33, -400])).toBe(true);
		expect(inCut(box, [10 + 2 * CUT_INSET, 32 + 2 * CUT_INSET, -400])).toBe(true);
	});
});

describe('where a footbridge meets a building (#1250)', () => {
	// One seed's first few doors here; every door of several seeds in bridgeJoin.sweep.test.ts.
	bridgeJoinChecks([1], 2);
});
