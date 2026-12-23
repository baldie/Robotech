// What switches.test.ts and switches.sweep.test.ts share (#2713).
import { interiorFor, type Interior } from './interior';
import { planOfficeFloor } from './office';
import { cityLayout } from './simCity';
import { TV_ITEM } from './tvs';

export const SEED = 7;

/** Every placement on every floor of `ids`, planned afresh (the plans are cached per inside). */
export function planned(inside: Interior) {
	return inside.floors.map((_, k) => planOfficeFloor(inside, k).placements);
}

export const tvsIn = (floors: ReturnType<typeof planned>) =>
	floors.flat().filter((p) => p.item === TV_ITEM).length;

/** The first few buildings of the city with floors to plan. */
export function sample(search: string, seed: number, n = 6): Interior[] {
	const layout = cityLayout(search, seed);
	const out: Interior[] = [];
	for (let id = 0; id < layout.buildings.length && out.length < n; id++) {
		const inside = interiorFor(layout, id);
		if (inside.floors.length > 1) out.push(inside);
	}
	return out;
}
