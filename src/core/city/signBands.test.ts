import { describe, expect, it } from 'vitest';
import { cityLayout } from './simCity';
import { withSignBands } from './signBands';
import { expectSignBands, sampleByFacade, signCity } from './signBands.checks';

// Shop signs off the windows (#1386): one seeded city, a few shops on every kind
// of wall (signBands.sweep.test.ts runs every shop sign of a dozen cities).
describe('shop signs off the windows (#1386)', () => {
	const city = signCity(5);
	it('moves a sign off the windows wherever its wall has a clear band; one with none keeps its place', () => {
		const tally = expectSignBands(city, sampleByFacade(city.before, 8));
		// The sample had signs over windows to move, and it moved them.
		expect(tally.over.before).toBeGreaterThan(10);
		expect(tally.over.after).toBeLessThan(tally.over.before / 2);
		// Across the archetypes: the punched and ribbon walls' signs move, a curtain wall's stay.
		for (const f of ['ribbon', 'grid', 'panel', 'banded'] as const) {
			const seen = tally.byFacade.get(f);
			expect(seen && ['band', 'nearest', 'shrunk'].some((m) => seen.has(m as never)), f).toBe(true);
		}
		expect([...(tally.byFacade.get('curtain') ?? [])]).toEqual(['kept']);
		// A plain wall has no glass over the shop: its sign moves only to clear the cornice (#1733).
		expect([...(tally.byFacade.get('plain') ?? [])].sort()).toEqual(['band', 'clear']);
	}, 120_000);
	it("takes a MARKET fascia off the first floor windows (David's screenshot)", () => {
		const market = city.before.signs.findIndex((s, i) => {
			if (s.roof || s.label !== 'MARKET' || s.building === undefined || s.building < 0)
				return false;
			const f = city.before.buildings[s.building]!.parts[0]!.facade;
			return (f === 'grid' || f === 'ribbon') && city.after.signs[i]!.y !== s.y;
		});
		expect(market).toBeGreaterThanOrEqual(0);
		expectSignBands(city, [market]);
	});
	it('is the layout alone: the same twice, and a city with it applied is left as it is', () => {
		const again = withSignBands(city.before);
		expect(again.signs).toEqual(city.after.signs);
		expect(withSignBands(city.after).signs).toEqual(city.after.signs);
	});
	it('leaves every sign where it was with ?signband=off', () => {
		expect(cityLayout('?signband=off', 5).signs).toEqual(city.before.signs);
	});
});
