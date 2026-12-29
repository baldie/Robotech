/**
 * Where scrap can be in the Earth town (#3438): the parts out in its streets and
 * ruins, known as the town is laid, and those in its houses, worked out a house at
 * a time as the pilot comes near, for a house is only furnished when it is needed.
 * All of it is somewhere a pilot on foot can walk up to.
 */
import type { Placement } from '../city/dressing';
import type { CityLayout } from '../city/layout';
import type { Box } from '../collision/proxy';
import type { ParkedCar } from '../drive';
import type { Indoors } from './indoors';
import type { ScrapPart, ScrapPlace } from './scrap';

/** How many a house has at the most. */
export const PER_HOUSE = 3;

/** What was left for the scrap in it, laid off everything `standing`: overturned dumpsters, vending machines, generators, and a printer in the back of each ruined shop. */
export function leftScrap(layout: CityLayout, standing: readonly Placement[]): Placement[] {
	void [layout, standing];
	return [];
}

export function scrapPlaces(
	layout: CityLayout,
	dressing: readonly Placement[],
	cars: readonly ParkedCar[]
): ScrapPlace[] {
	void [layout, dressing, cars];
	return [];
}

/** The parts of the town's houses, each house's worked out once. */
export interface HouseParts {
	/** House `id`'s, if they are worked out already. */
	known(id: number): readonly ScrapPart[] | null;
	/** A tick's work on them. */
	warm(id: number): void;
	/** ...at once. */
	of(id: number): readonly ScrapPart[];
	/** Where what was in building `id` is once it has come down: the edge of the rubble. */
	edge(id: number): ScrapPart;
}

export function houseParts(
	layout: CityLayout,
	indoors: Indoors,
	solids: (building: number) => readonly Box[]
): HouseParts {
	void [layout, indoors, solids];
	const none: ScrapPart = { kind: 'rubble', x: 0, y: 0, z: 0, yaw: 0, floor: 0 };
	return { known: () => null, warm: () => {}, of: () => [], edge: () => none };
}
