// The character of Macross City's streets (#1045, the city upgrade's slice 2):
// which pack's props line each one. Engine-free and pure: the same layout
// always gives the same characters, and nothing here draws from a stream, so
// no street, lot or pickup moves with it.
//
//  - `downtown`: the boulevard, the avenue, and the streets of the middle,
//    round the square. River City's future lamp and bench, the Mega Kit's props.
//  - `shotengai`: a 26 m street where most of the buildings along it stand
//    28 m or lower. The Japanese Street pack's light, vending machines,
//    bicycles, scooters, potted plants, post box, phone booth and lanterns.
//  - `plain`: the rest. The Mega Kit's set.
import { localeOf } from '../world/locale';
import { SIDEWALK, type Building, type CityLayout, type Street } from './layout';
import { locate } from './ways';

export type StreetCharacter = 'downtown' | 'shotengai' | 'plain';

/** Every character, in the order the Options and the tests name them. */
export const STREET_CHARACTERS: readonly StreetCharacter[] = ['downtown', 'shotengai', 'plain'];

/** The width of an ordinary street (layout.ts STREET): the only one a shotengai can be. */
const SHOTENGAI_WIDTH = 26;
/** A shotengai's buildings stand this tall or lower, most of them. */
const LOW_RISE = 28;
/** A street of the middle comes this close to the square (or, with none, the city's centre), metres. */
const MIDDLE = 320;
/** A building lines a street when its lot comes this close to the street's kerb, metres. */
const FRONTAGE = SIDEWALK + 4;

/** A building's height: its top part's roof. */
const heightOf = (b: Building) => Math.max(...b.parts.map((p) => p.y1));

/** The buildings along a street, both sides. */
function frontage(layout: CityLayout, s: Street): Building[] {
	const reach = s.width / 2 + FRONTAGE;
	return layout.buildings.filter((b) => {
		const r = b.lot;
		const [a0, a1, c0, c1] = s.axis === 'x' ? [r.x0, r.x1, r.z0, r.z1] : [r.z0, r.z1, r.x0, r.x1];
		if (a1 < s.from || a0 > s.to) return false;
		// The gap across, from the street's centre line to the lot's near edge.
		const gap = Math.max(c0 - s.at, s.at - c1, 0);
		return gap <= reach;
	});
}

/** How far the street comes to a point, metres. */
function distanceTo(s: Street, x: number, z: number): number {
	const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
	const off = Math.max(s.from - along, along - s.to, 0);
	return Math.hypot(off, across - s.at);
}

/** The character of one of the layout's streets. */
export function streetCharacter(layout: CityLayout, street: Street): StreetCharacter {
	if (street.median > 0) return 'downtown';
	const { ground, smallTown } = localeOf(layout);
	if (smallTown) return 'plain';
	const middle = layout.square ?? {
		x: (ground.x0 + ground.x1) / 2,
		z: (ground.z0 + ground.z1) / 2
	};
	if (distanceTo(street, middle.x, middle.z) <= MIDDLE) return 'downtown';
	if (street.width === SHOTENGAI_WIDTH) {
		const along = frontage(layout, street);
		const low = along.filter((b) => heightOf(b) <= LOW_RISE).length;
		if (along.length > 0 && low * 2 > along.length) return 'shotengai';
	}
	return 'plain';
}

const cache = new WeakMap<CityLayout, readonly StreetCharacter[]>();

/** Every street's character, in the layout's order. */
export function streetCharacters(layout: CityLayout): readonly StreetCharacter[] {
	let known = cache.get(layout);
	if (!known) cache.set(layout, (known = layout.streets.map((s) => streetCharacter(layout, s))));
	return known;
}

/**
 * The character of the street a point on the paving stands beside: the
 * avenue's is downtown; else the nearest grid street's, within its sidewalk
 * and a few metres; else plain (a park's middle, a plaza).
 */
export function characterAt(layout: CityLayout, x: number, z: number): StreetCharacter {
	for (const w of layout.ways ?? []) {
		if (w.kind !== 'avenue') continue;
		const at = locate(w, x, z);
		if (at && !at.beyond && Math.abs(at.across) <= w.width / 2 + SIDEWALK + 2) return 'downtown';
	}
	const characters = streetCharacters(layout);
	let best = Infinity;
	let found: StreetCharacter = 'plain';
	layout.streets.forEach((s, i) => {
		const d = distanceTo(s, x, z) - s.width / 2;
		if (d <= SIDEWALK + 2 && d < best) {
			best = d;
			found = characters[i]!;
		}
	});
	return found;
}
