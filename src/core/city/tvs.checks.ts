// How common the TVs are (#1139), shared by tvs.test.ts (a small seeded
// sample) and tvs.sweep.test.ts (many cities): engine-free, no expect, so
// each test asserts what it reads.
import { isHome } from './homes';
import { createInteriors } from './interior';
import { macrossCity } from './levels';
import { planOfficeFloor, siteOf } from './office';
import { TV_ITEM } from './tvs';

/** A sample: city seeds, and every `stride`th building of each, all its floors. */
export interface TvSample {
	readonly seeds: readonly number[];
	readonly stride: number;
}

export interface TvCount {
	/** TVs in the sample, every city together. */
	readonly total: number;
	/** Of them, those in break rooms: the only TVs before #1139. */
	readonly inBreakRooms: number;
	/** Rooms holding two or more, as `seed/building/floor room`. */
	readonly doubled: readonly string[];
}

/** Counts the sample's TVs (the TVs must be switched on). */
export function countTvs(sample: TvSample): TvCount {
	let total = 0;
	let inBreakRooms = 0;
	const doubled: string[] = [];
	for (const seed of sample.seeds) {
		// The offices' TVs (#1139): counted in the shipped city, skipping its homes
		// (#1290), whose upper floors are flats and place no office TVs.
		const city = macrossCity(seed, { avenue: false, hull: false });
		const interiors = createInteriors(city, 8);
		for (let id = 0; id < city.buildings.length; id += sample.stride) {
			if (isHome(city, id)) continue;
			const inside = interiors.interiorFor(id);
			for (let k = 0; k < inside.floors.length; k++) {
				const { placements, uses } = planOfficeFloor(inside, k);
				const site = siteOf(inside, inside.floors[k]!);
				const rooms = new Map<string, number>();
				for (const p of placements) {
					if (p.item !== TV_ITEM) continue;
					const room = site.roomOf([p.x, p.z]);
					rooms.set(room, (rooms.get(room) ?? 0) + 1);
					total++;
					if (uses.get(room) === 'break') inBreakRooms++;
				}
				for (const [room, n] of rooms) if (n > 1) doubled.push(`${seed}/${id}/${k} ${room}`);
			}
		}
	}
	return { total, inBreakRooms, doubled };
}

// The grid city office.test.ts samples, with the same spread of buildings.
export const city = macrossCity(5, { avenue: false, hull: false });
/** The same city laid out with `?tvs=off` (#1980: the switch is the city's). */
export const cityOff = { ...city, tvs: false as const };
export const SAMPLE = [0, 1, 2, 50, 120, 361, 373, 500, 768];
export const FLOORS = 6;

/**
 * How common TVs are (#1139): a small seeded sample, and its TVs before
 * #1139, all in break rooms (measured once, with the extras off). The sweep
 * (tvs.sweep.test.ts) holds the same over many cities. 231 until every
 * high-rise took a double-height lobby (#1095): the storey it leaves out had
 * break rooms. 217 until a shop's street floor became its own behind its signs
 * (#1487): two break rooms there are the shop's floor now. 281 (every 40th building, not 60) once the count
 * skips the shipped city's homes (#1290, #1485), whose flats place no office TVs.
 */
export const COMMON: TvSample = { seeds: [2, 4, 6, 8], stride: 40 };
export const COMMON_BEFORE = 281;
