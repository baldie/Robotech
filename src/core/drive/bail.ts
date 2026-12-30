/** Jumping off the Cyclone at speed (#3816): stubs, for the tests that come first. */
import type { MovedCar } from './drive';

export interface BailTuning {
	readonly drag: number;
	readonly stops: number;
}

export const BAIL: BailTuning = { drag: 5, stops: 3 };

export const pickBail = (search: string): boolean => search === 'not yet';

/** Whether `m` rolls on with nobody on it and its engine running. */
export const runsLoose = (m: MovedCar): boolean => m.id < 0;
