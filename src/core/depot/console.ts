/** Where a city's store consoles stand (#2176): a typed stub, for the tests that come before the code. */
import type { CityLayout } from '../city/layout';
import type { ConsoleSpot } from '../city/storeConsole';

export interface StoreConsole {
	readonly building: number;
	readonly room: 'depot' | 'bunker';
	readonly at: ConsoleSpot;
}

export function storeConsoles(_layout: CityLayout): StoreConsole[] {
	return [];
}
