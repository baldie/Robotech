/**
 * Where a city's store consoles stand (#2176). David's words for the two
 * places (#1773, #2421): the depot is the room under the blockhouse, the
 * bunker the hangar's hall down its stairs. Each depot has a console in its
 * room, and one in its bunker where it has one (#1771).
 *
 * A shed (`?depot=shed`, #446's look for comparison) has no room to put one
 * in: its store stays at the rack on the sidewalk, with no console drawn.
 */
import { bunkerDressOf } from '../city/bunker';
import type { CityLayout } from '../city/layout';
import type { ConsoleSpot } from '../city/storeConsole';
import { depotsOf } from './depots';

export interface StoreConsole {
	/** The depot building whose store it is. */
	readonly building: number;
	readonly room: 'depot' | 'bunker';
	readonly at: ConsoleSpot;
}

/** Every place a city's store opens at, the depots in building order, each its room's and then its bunker's. */
export function storeConsoles(layout: CityLayout): StoreConsole[] {
	return depotsOf(layout).flatMap(({ building, bunker, rack, out }): StoreConsole[] => {
		const at = bunker
			? bunkerDressOf(layout, building).console
			: { ...rack, yaw: Math.atan2(out.x, out.z) };
		const hangar = layout.spacyHangars?.find((h) => h.building === building);
		return [
			{ building, room: 'depot', at },
			...(hangar ? [{ building, room: 'bunker' as const, at: hangar.console }] : [])
		];
	});
}
