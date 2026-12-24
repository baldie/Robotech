/**
 * Where a run's supplies lie and where the spare can rise (#835 slice 5), from
 * the city's sim side alone (core/city/simCity): the page's city kits
 * (render/city/biome) and a server's rules (core/net/cityRules) ask the same
 * functions, so both place the same supplies for the same seed and pick from
 * the same bays.
 *
 * Engine-free (Decision 0002). Each is worked out the first time it is asked
 * for, once a city.
 */
import { cassetteEnabled } from '../cassette/cassette';
import { cassetteSites } from '../cassette/sites';
import { depotsOf } from '../depot/depots';
import type { Vec3 } from '../math';
import { SUPPLIES, type Supply } from '../meters/supplies';
import { bayCandidates } from '../spare/bays';
import { footBoxes } from '../world/city';
import { citySpawn } from './biome';
import { hungLanterns } from './lanterns';
import type { CitySim } from './simCity';
import {
	clearOf,
	likelyFights,
	lineUp,
	placeSupplies,
	wantsLineUp,
	type Blocked
} from './supplies';

const placers = new WeakMap<CitySim, Map<string, (seed: number) => readonly Supply[]>>();

/**
 * The run's supplies in `sim`'s city for a seed (#443): clear of what the
 * pilot walks into, some by the breach and the cassette's shops (#439 rule
 * 5), a missile crate by each UN Spacy depot's rack (#446). `?supplies=lineup`
 * (capture only): one of each ahead of the spawn, whatever the seed.
 */
export function supplyPlacer(sim: CitySim, search: string): (seed: number) => readonly Supply[] {
	let bySearch = placers.get(sim);
	if (!bySearch) placers.set(sim, (bySearch = new Map()));
	const known = bySearch.get(search);
	if (known) return known;
	const { layout } = sim;
	const lined = wantsLineUp(search) ? lineUp(layout, citySpawn(layout, search)) : null;
	let blocked: Blocked | null = null;
	const place = (seed: number): readonly Supply[] =>
		lined ??
		placeSupplies(layout, (blocked ??= clearOf(footBoxes(sim.world))), seed, SUPPLIES, {
			fights: likelyFights(
				layout,
				cassetteEnabled(search) ? cassetteSites(layout) : null,
				sim.breach ?? undefined
			),
			caches: depotsOf(layout).map((d) => ({ x: d.rack.x, z: d.rack.z }))
		});
	bySearch.set(search, place);
	return place;
}

const bays = new WeakMap<CitySim, readonly Vec3[]>();

/**
 * The spare's bays in `sim`'s city (#451): the intersections clear of the
 * street's cars, debris, smoke and dressing, the shotengai's lanterns too
 * where they hang (not on low power, as the page's props).
 */
export function spareBays(sim: CitySim, lowPower: boolean): readonly Vec3[] {
	const known = bays.get(sim);
	if (known) return known;
	const { layout, evacuation, dressing } = sim;
	const lanterns = lowPower || layout.oldProps ? [] : hungLanterns(layout);
	const out = bayCandidates(layout, [
		...evacuation.cars,
		...evacuation.things,
		...evacuation.debris,
		...evacuation.smokes,
		...dressing,
		...evacuation.cars,
		...lanterns,
		// The checkpoints at the road exits (#1211).
		...sim.checkpointPieces,
		// The depots' stores (#1213): no spare comes up through a container.
		...sim.stores.map((p) => p.placement)
	]);
	bays.set(sim, out);
	return out;
}
