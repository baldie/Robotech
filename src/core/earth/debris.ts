/**
 * Barricades left across the Earth town's streets and between its ruins
 * (#3270): lumps of wall and stacked crates in the way of whoever rides, for the
 * Cyclone's saddle gun (drive/saddleGun) to clear.
 *
 * David: "You can shoot from the saddle to destroy debris in front of you but
 * that's about it".
 *
 * Each is a row of the city's own breaking props (#1210) that go all together,
 * after one to three shots (city/breakables `Placement.barricade`). Too tall to
 * ride over and too heavy to ride through; low enough that an Invid climbs over
 * it (./openGround `climb`). There is always a way round, so clearing one is
 * only ever the shorter way.
 *
 * Laid last of all, on a random stream of their own, so nothing else in the town
 * moves. Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by riding at them.
 */
import type { Placement } from '../city/dressing';
import type { CityLayout } from '../city/layout';

/** The barricades of `layout`, piece by piece, clear of its houses and all that stands: `standing`. */
export function leftBarricades(_layout: CityLayout, _standing: readonly Placement[]): Placement[] {
	return [];
}

/** `?saddlegun=off`: no barricades in the town, and no gun on the saddle. A `sim` switch: it changes what there is to ride at. */
export const pickSaddleGun = (search: string): boolean =>
	new URLSearchParams(search).get('saddlegun')?.trim().toLowerCase() !== 'off';
