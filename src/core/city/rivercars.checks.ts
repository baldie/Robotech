// What rivercars.test.ts and rivercars.sweep.test.ts share (#2713).
import { RIVER_CARS, type ItemRef } from './kits';

export const CARS: readonly ItemRef[] = [
	...new Set([...RIVER_CARS.car, ...RIVER_CARS.sedan, ...RIVER_CARS.van])
];
