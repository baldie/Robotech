/**
 * What the pilot's foot comes down on (#1257), from the place it is in
 * (#1763): metal on a lift car's floor or aboard a tram car (`inLift`), the
 * place's own floor (indoors on a building's floors and in a bunker room),
 * else the ground's (core/city/surface `groundSurface`: grass or concrete).
 * Glass is the caller's, over all.
 */
import type { StepSurface } from '../audio/steps';
import type { Vec3 } from '../math';
import type { CityLayout } from '../city/layout';
import { groundSurface } from '../city/surface';
import { placeAt, placeWorld } from './place';

export function footSurface(
	layout: CityLayout,
	at: Vec3,
	inLift = false
): Exclude<StepSurface, 'glass'> {
	if (inLift) return 'metal';
	return placeAt(placeWorld(layout), at).rules.floor ?? groundSurface(layout, at);
}
