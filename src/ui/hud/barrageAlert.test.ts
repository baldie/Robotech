import { describe, expect, it } from 'vitest';
import type { BarrageView } from '../../core/beacon/barrage';
import { alertWords, arrowTurn } from './barrageAlert';

const view = (over: Partial<BarrageView> = {}): BarrageView => ({
	at: { x: 0, y: 20, z: 0 },
	radius: 190,
	warn: true,
	left: 6200,
	alert: { building: 7, clear: 84.4, away: 0 },
	...over
});

describe("the barrage's HUD alert (#1618)", () => {
	it('names the danger in plain words, counts down, and says how far out the ring is', () => {
		expect(alertWords(view())).toEqual({
			title: 'Destroid barrage in 7 s',
			line: 'Get out of the building: clear the red ring, 84 m'
		});
		// Outdoors, or with no barrage: nothing.
		expect(alertWords(view({ alert: null }))).toBeNull();
		expect(alertWords(null)).toBeNull();
	});

	it('once the shells are landing it says so', () => {
		expect(alertWords(view({ warn: false, left: 0 }))?.title).toBe('Destroid barrage landing');
	});

	it("points the way out from the camera's heading", () => {
		expect(arrowTurn(0, 0)).toBeCloseTo(0, 6);
		// The way out is +x, the camera faces +z: to the right.
		expect(arrowTurn(Math.PI / 2, 0)).toBeCloseTo(Math.PI / 2, 6);
		// Behind, the short way round.
		expect(Math.abs(arrowTurn(Math.PI, 0))).toBeCloseTo(Math.PI, 6);
		expect(arrowTurn(-Math.PI / 2 + 0.1, Math.PI)).toBeCloseTo(Math.PI / 2 + 0.1, 6);
	});
});
