import { describe, expect, it } from 'vitest';
import type { BarrageView } from '../../core/beacon/barrage';
import { alertAnnounce, alertLook, arrowTurn, type AlertLook } from './barrageAlert';

const view = (over: Partial<BarrageView> = {}): BarrageView => ({
	at: { x: 0, y: 20, z: 0 },
	radius: 190,
	warn: true,
	left: 6200,
	inZone: null,
	...over
});
const zone = { clear: 84.4, away: 0, building: 7 };

describe("the barrage's HUD alert (#1618, #1727)", () => {
	it('every pilot sees the headline counting down, with no get-out line', () => {
		expect(alertLook(view())).toEqual({ title: 'Destroid barrage in 7 s', red: false });
		expect(alertLook(null)).toBeNull();
	});

	it('red only while core says the pilot is in the zone, indoors or out; the words do not change', () => {
		expect(alertLook(view({ inZone: zone }))).toEqual({
			title: 'Destroid barrage in 7 s',
			red: true
		});
		expect(alertLook(view({ inZone: { ...zone, building: null } }))?.red).toBe(true);
		expect(alertLook(view({ inZone: null }))?.red).toBe(false);
	});

	it('once the shells are landing it says so', () => {
		expect(alertLook(view({ warn: false, left: 0 }))?.title).toBe('Destroid barrage landing');
	});

	it('screen readers hear the headline once per warning (#1719): not each second, not on turning red or back', () => {
		const frames: (BarrageView | null)[] = [
			null,
			view({ left: 12_000 }),
			view({ left: 11_000 }),
			view({ left: 10_000, inZone: zone }),
			view({ left: 9_000 }),
			view({ warn: false, left: 0, inZone: zone }),
			null,
			view({ left: 5_000 })
		];
		const heard: string[] = [];
		let shown = false;
		for (const f of frames) {
			const look: AlertLook | null = alertLook(f);
			const said = alertAnnounce(look, shown);
			if (said !== null) heard.push(said);
			shown = !!look;
		}
		expect(heard).toEqual(['Destroid barrage in 12 s', 'Destroid barrage in 5 s']);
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
