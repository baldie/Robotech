/**
 * What the pilot's foot comes down on (#1257), from the place it is in
 * (#1763): metal on a lift car's floor or aboard a tram car (`inLift`), wood
 * inside the Earth town's wooden homes (#2912, #3456), the place's own floor
 * (indoors on a building's floors and in a bunker room), else the ground's
 * (core/city/surface `groundSurface`: grass or concrete). Glass is the
 * caller's, over all.
 */
import type { StepSurface } from '../audio/steps';
import type { Vec3 } from '../math';
import type { CityLayout } from '../city/layout';
import { groundSurface } from '../city/surface';
import { isHomeId } from '../earth/homePrefabs';
import { placeAt, placeWorld } from './place';

export function footSurface(
	layout: CityLayout,
	at: Vec3,
	inLift = false
): Exclude<StepSurface, 'glass'> {
	if (inLift) return 'metal';
	const place = placeAt(placeWorld(layout), at);
	if (place.kind === 'interior' && place.building !== null) {
		const prefab = layout.buildings[place.building]?.prefab;
		if (prefab && isHomeId(prefab.id)) return 'wood';
	}
	return place.rules.floor ?? groundSurface(layout, at);
}
