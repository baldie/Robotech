import { describe, expect, it } from 'vitest';
import { holdDress } from './holdDress';
import { holdJoin, holdJoinPlacements } from './holdJoin';
import { checkHoldJoin } from './holdJoin.checks';
import { macrossCity } from './levels';
import { pickHoldJoin } from './pick';

describe("the hold's wall base and end doors (#1217)", () => {
	it('is standard, `?holdjoin=off` the plain wall', () => {
		expect(pickHoldJoin('')).toBe('kit');
		expect(pickHoldJoin('?holdjoin=kit')).toBe('kit');
		expect(pickHoldJoin('?holdjoin=off')).toBe('off');
	});

	it('is plated round the doors and along the foot, in budget and out of the way', () => {
		checkHoldJoin(macrossCity(5));
	});

	it("leaves #670's dressing as it was, and a new city gets a new join", () => {
		const city = macrossCity(5);
		const dress = holdDress(city);
		const before = JSON.stringify(dress);
		const a = holdJoinPlacements(holdJoin(city, dress, { lowPower: false }));
		expect(JSON.stringify(dress)).toBe(before);
		const other = macrossCity(6);
		expect(holdJoinPlacements(holdJoin(other, holdDress(other), { lowPower: false }))).not.toEqual(
			a
		);
	});

	it('frames no door with the doors off, and still plates the foot', () => {
		const city = macrossCity(5);
		const dress = holdDress(city, { endDoors: false });
		const pieces = holdJoin(city, dress, { lowPower: false, endDoors: false });
		expect(pieces.some((p) => p.placement.item === 'holdjoin/piston')).toBe(false);
		expect(pieces.length).toBeGreaterThan(50);
	});

	it('stands with #670 off too', () => {
		expect(holdJoin(macrossCity(5), null, { lowPower: true }).length).toBeGreaterThan(50);
	});
});
