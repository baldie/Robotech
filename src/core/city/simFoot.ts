/**
 * The city on foot, built from the seed (#835 slice 6, the plan's 2e): the
 * world the pilot walks on and into before the street breaks, the cassette's
 * roofs and the spots its held Zentraedi stand on, and the beacon's hatches.
 * Plain sim, no engine: the page's city (render/city/biome) and a server's
 * rules (core/net/cityRules) build them here from the same `CitySim`, so the
 * two stand on the same city.
 *
 * And (#835 slice 7) the protoculture in its buildings, which reach (#701)
 * reads, as a server holds it.
 *
 * What the street's breakables and ruins do to the foot world (core/city/biome
 * `standingPosts`, core/city/ruin `ruinedWorld`) is still the page's: those
 * live in render kits until the no-amends work moves them (#813).
 */
import { roofTops, type Tops } from '../cassette/songRun';
import { cassetteSites, holdSpots } from '../cassette/sites';
import { hatchSites, type HatchSite } from '../beacon/hatch';
import { CITY_FLOOR } from '../guardian/floor';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import { createProtoculture, type Protoculture } from '../onfoot/protoculture';
import { pickEconomy } from '../economy/economy';
import { pickWaves } from '../waves/waves';
import { createFootWorld, type FootWorld } from '../onfoot/world';
import { pickShelves, shelvesOf } from '../onfoot/shelfGoods';
import { footBoxes, groundBoxes, standBoxes } from '../world/city';
import type { CityLayout } from './layout';
import { pickAllInteriors, pickInteriors, pickOffices } from './pick';
import { allInteriors, INTERIOR_STREAM, NO_STREAM, type StreamTuning } from './stream';
import type { CitySim } from './simCity';
import { pickWindowDolls } from './windowDolls';

/**
 * How far the insides stream round the pilot (#410): none with
 * `?interiors=off`, far wider with Every building inside (#629).
 */
export function footStream(search: string, lowPower: boolean): StreamTuning {
	const stream = pickInteriors(search);
	if (stream && pickAllInteriors(search)) return allInteriors(lowPower);
	return stream ? INTERIOR_STREAM : NO_STREAM;
}

/**
 * The foot world (#222) as the city stands before anything breaks: the
 * city's boxes at human scale, its raised ground (#592), the offices (#374)
 * and the shop shelves (#1061) in the pilot's way. A fresh one each call:
 * it holds the insides streamed round the pilot.
 */
export function footWorldOf(
	layout: CityLayout,
	boxes: readonly Box[],
	ground: readonly Box[],
	search: string,
	lowPower: boolean
): FootWorld {
	return createFootWorld(layout, boxes, {
		ground,
		offices: pickOffices(search),
		stream: footStream(search, lowPower),
		shelves: pickShelves(search) ? shelvesOf : undefined
	});
}

/** `sim`'s foot world, as `footWorldOf` builds it from the sim's own boxes. */
export function simFootWorld(sim: CitySim, search: string, lowPower: boolean): FootWorld {
	return footWorldOf(sim.layout, footBoxes(sim.world), groundBoxes(sim.world), search, lowPower);
}

const tops = new WeakMap<CitySim, Tops>();
/** The roof height at a point on plan in `sim` (0 over the street), looked up by cell (#892). */
export function simTops(sim: CitySim): Tops {
	let t = tops.get(sim);
	if (!t) tops.set(sim, (t = roofTops(sim.layout.buildings)));
	return t;
}

const spots = new WeakMap<CitySim, readonly (readonly Vec3[])[]>();
/**
 * Where the song's held Zentraedi stand before each radio shop (#786, #1482),
 * in `stereos` order, each best first: clear of everything solid on the
 * street, the hold's slabs left out. None with no shops.
 */
export function simHoldSpots(sim: CitySim): readonly (readonly Vec3[])[] {
	let s = spots.get(sim);
	if (!s) {
		const sites = cassetteSites(sim.layout);
		const solids = sites ? standBoxes(sim.world) : [];
		spots.set(sim, (s = sites ? sites.stereos.map((st) => holdSpots(st, solids)) : []));
	}
	return s;
}

const hatches = new WeakMap<CitySim, HatchSite[]>();
/** The Destroid's floor hatches in `sim` (#1030), found the first time a beacon is planted. */
export function simHatches(sim: CitySim): readonly HatchSite[] {
	let h = hatches.get(sim);
	if (!h) hatches.set(sim, (h = hatchSites(sim.layout, CITY_FLOOR)));
	return h;
}

const protocultures = new WeakMap<CitySim, Protoculture>();
/**
 * The protoculture in `sim`'s buildings (#361), on its own foot world, the
 * city unbroken: what a server's reach (#701) reads, made once a city. The
 * page reads its own, the one the pilot collects (render/city/biome).
 */
export function simProtoculture(sim: CitySim, search: string, lowPower: boolean): Protoculture {
	let p = protocultures.get(sim);
	if (!p) {
		const world = simFootWorld(sim, search, lowPower);
		const options = {
			offices: pickOffices(search),
			windows: pickWindowDolls(search),
			// Rooftop dolls (#1822), with the Endless economy.
			roofs: pickEconomy(search) !== null && pickWaves(search) !== null
		};
		protocultures.set(sim, (p = createProtoculture(world, options)));
	}
	return p;
}
