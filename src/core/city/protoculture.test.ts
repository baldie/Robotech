import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { gap } from './placement';
import { pickupGuess, PROTOCULTURE_SPREAD, protocultureCounts, spotsOn } from './protoculture';
import { interiorFor } from './interior';
import { furnishInterior } from './furnish';
import { furnishOfficeFloor } from './office';
import { pickupChecks, pickupSample } from './protoculture.checks';
import { pickProtoculture } from './pick';
import { RADAR } from '../onfoot/radar';

const city = cityLayout(1);
describe('pickupFloors (#415)', () => {
	it('guesses nothing for a building that holds none, without building its inside', () => {
		const none = city.buildings.findIndex((_, i) => !protocultureCounts(city).has(i));
		expect(pickupGuess(city, none)).toEqual([]);
	});
});

describe('protocultureCounts (#439, rule 1)', () => {
	const seeds = [1, 2, 3, 5, 8, 13];
	const cities = seeds.map((seed) => cityLayout(seed));

	it('keeps every two buildings with protoculture the spacing apart, lot to lot, on every seed', () => {
		const offenders: string[] = [];
		for (const layout of cities) {
			const ids = [...protocultureCounts(layout).keys()];
			for (let a = 0; a < ids.length; a++)
				for (let b = a + 1; b < ids.length; b++) {
					const d = gap(layout.buildings[ids[a]!]!.lot, layout.buildings[ids[b]!]!.lot);
					if (d < PROTOCULTURE_SPREAD.spacing)
						offenders.push(`seed ${layout.seed}: ${ids[a]} and ${ids[b]} ${d.toFixed(1)} m`);
				}
		}
		expect(offenders).toEqual([]);
	});

	it('is the same for the same seed, and differs from one seed to the next', () => {
		const again = cityLayout(1);
		expect([...protocultureCounts(again)]).toEqual([...protocultureCounts(city)]);
		const keys = cities.map((l) => [...protocultureCounts(l).keys()].join());
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('leaves a city worth searching: a few hundred pickups, none far from anywhere', () => {
		for (const layout of cities) {
			const counts = protocultureCounts(layout);
			const total = [...counts.values()].reduce((a, b) => a + b, 0);
			// Thinned in #654: some 165 where there were 280.
			expect(total, `seed ${layout.seed}`).toBeGreaterThan(120);
			expect(total, `seed ${layout.seed}`).toBeLessThan(220);
			expect([...counts.values()].every((n) => n >= 1 && n <= 3)).toBe(true);
			// From every building, one with protoculture is within the radar's rim (#415, #654: 150 m).
			const centre = (i: number) => {
				const l = layout.buildings[i]!.lot;
				return [(l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2] as const;
			};
			const ids = [...counts.keys()];
			const stranded = layout.buildings
				.map((_, i) => i)
				.filter((i) => {
					const [x, z] = centre(i);
					return ids.every((h) => Math.hypot(centre(h)[0] - x, centre(h)[1] - z) > RADAR.rim);
				});
			expect(stranded, `seed ${layout.seed}`).toEqual([]);
		}
	});
});

// A small sample: every 48th building and every 16th that holds protoculture.
// The larger one (every 24th, every 8th holder) is in protoculture.sweep.test.ts,
// which `npm run ci` and CI run (#472).
describe('pickups, a sample of the city', () => {
	pickupChecks({ city, ids: pickupSample(city, 48, 16), minHolding: 6, offices: 1, revisits: 6 });
});

describe('pickProtoculture (#361): standard since David kept it', () => {
	it('is on by default, and `?protoculture=off` is a kill switch', () => {
		expect(pickProtoculture('')).toBe(true);
		expect(pickProtoculture('?biome=city')).toBe(true);
		expect(pickProtoculture('?protoculture=on')).toBe(true);
		expect(pickProtoculture('?protoculture=off')).toBe(false);
		expect(pickProtoculture('?protoculture=0')).toBe(false);
		expect(pickProtoculture('?protoculture=false')).toBe(false);
	});
});

describe('spotsOn, looking only near each cell (#675)', () => {
	// A fingerprint of every spot on every floor of a few buildings, taken from
	// the brute-force spotsOn before #675 made it look only at the walls and
	// furniture near each cell: the same spots, to the bit.
	// Fixed buildings, whatever holds protoculture: spots are worked out for any floor.
	const ids = [12, 80, 150, 300];
	const fingerprint = () => {
		let n = 0,
			sum = 0;
		for (const id of ids) {
			const inside = interiorFor(city, id);
			const plain = furnishInterior(inside);
			inside.floors.forEach((_, k) => {
				for (const [x, z] of spotsOn(inside, k, [...plain, ...furnishOfficeFloor(inside, k)])) {
					n++;
					sum = (sum * 31 + Math.round(x * 1000) * 7 + Math.round(z * 1000)) % 1_000_000_007;
				}
			});
		}
		return { n, sum };
	};

	it('finds the same spots as before', () => {
		expect(fingerprint()).toEqual({ n: 89191, sum: -721299550 });
	});
});
