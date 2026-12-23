import { describe, expect, it } from 'vitest';
import { streetDoorsOf } from '../city/interior';
import { CITY, cityLayout, type Building, type CityLayout } from '../city/layout';
import { cityLayout as gameCity } from '../city/simCity';
import { blocked, mindWorld } from '../mind/world';
import { localeOf, SDF1_HOLD, type Locale } from './locale';

// A place hands its ground to the shared city code (#2775). The SDF-1's hold is
// every city's unless it says otherwise; a town laid well outside the hold's
// footprint gets what the city's buildings and foes get.

/** The town's ground: none of it over the hold's. */
const GROUND = { x0: 3000, x1: 3400, z0: 2000, z1: 2300 };
const MAIN = 2150;

/** One main street and a row of two-storey houses along each side, on nothing of the city's. */
function town(locale?: Locale): CityLayout {
	const city = cityLayout(1);
	const facade = city.buildings[0]!.parts[0]!.facade;
	const house = (x: number, z0: number): Building => {
		const lot = { x0: x, x1: x + 20, z0, z1: z0 + 16 };
		return {
			lot,
			archetype: city.buildings[0]!.archetype,
			roof: city.buildings[0]!.roof,
			parapet: false,
			parts: [{ ...lot, shape: 'box', y0: 0, y1: 8, facade, color: 0, shops: false }]
		};
	};
	const xs = [3060, 3120, 3180, 3240, 3300];
	return {
		seed: 5,
		streets: [
			{ axis: 'x', at: MAIN, width: 12, median: 0, from: GROUND.x0, to: GROUND.x1 },
			{ axis: 'z', at: 3030, width: 12, median: 0, from: GROUND.z0, to: GROUND.z1 }
		],
		buildings: xs.flatMap((x) => [house(x, MAIN + 12), house(x, MAIN - 12 - 16)]),
		open: [],
		props: [],
		bridges: [],
		signs: [],
		windowWall: { x: GROUND.x1, sill: 0, columns: [], rows: [] },
		highway: null,
		gantries: [],
		awnings: [],
		...(locale ? { locale } : {})
	};
}

describe('the place a city stands in (#2775)', () => {
	it("is the SDF-1's hold, at its own numbers, for every city the game lays", () => {
		const { x0, x1, z0, z1 } = CITY;
		expect(SDF1_HOLD.ground).toEqual({ x0, x1, z0, z1 });
		for (const city of [cityLayout(1), gameCity('', 4)]) {
			// Left out, not written in: the layout is the one it was, field for field.
			expect('locale' in city).toBe(false);
			expect(localeOf(city)).toBe(SDF1_HOLD);
		}
	});

	it("opens a back door in every house of a town outside the hold's footprint", () => {
		const t = town({ ground: GROUND });
		t.buildings.forEach((_, id) => {
			const doors = streetDoorsOf(t, id);
			expect(
				doors.some((d) => !d.back),
				`house ${id}, street door`
			).toBe(true);
			expect(
				doors.some((d) => d.back),
				`house ${id}, back door`
			).toBe(true);
		});
	});

	it('opens none onto ground the locale does not have', () => {
		const south = town().buildings.flatMap((b, id) => (b.lot.z1 < MAIN ? [id] : []));
		/** Back doors out of the south row's back walls, with the ground ending at `z0`. */
		const rear = (z0: number) => {
			const t = town({ ground: { ...GROUND, z0 } });
			return south.flatMap((id) => streetDoorsOf(t, id).filter((d) => d.back && d.out[1] === -1));
		};
		expect(rear(GROUND.z0).length).toBeGreaterThan(0);
		expect(rear(MAIN - 12 - 16)).toEqual([]);
	});

	it("keeps the enemies' map to the place's ground, 10 m in from its edges", () => {
		const at = (w: ReturnType<typeof mindWorld>, x: number, z: number) =>
			blocked(w, x, z, 0, 10, 2);
		const w = mindWorld(town({ ground: GROUND }), false);
		expect(at(w, 3200, MAIN), 'the middle of its main street').toBe(false);
		expect(at(w, GROUND.x0 + 9, MAIN), 'its edge').toBe(true);
		expect(at(w, 0, 0), "the hold's middle, off its ground").toBe(true);
		// The city's, as it was.
		expect(mindWorld(cityLayout(1), false).bounds).toEqual({
			x0: -1190,
			x1: 1190,
			z0: -690,
			z1: 690
		});
	});
});
