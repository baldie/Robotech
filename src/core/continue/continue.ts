import type { Biome } from '../city/pick';
import type { Run } from '../run';

export interface Carried {
	readonly kills: number;
	readonly worth: number;
	readonly ms: number;
}
export const CONTINUE_KEY = 'robotech.continue';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/* Stubs: the tests come first (#2907). */
export const pickContinue = (_search: string): boolean => false;
export const nextBiome = (_at: { on: boolean; from: Biome; shared: boolean }): Biome | null => null;
export const carriedOf = (_run: Run): Carried => ({ kills: -1, worth: -1, ms: -1 });
export const isCarried = (_x: unknown): _x is Carried => false;
export const markContinue = (_store: Store | null | undefined, _carried: Carried): boolean => false;
export const consumeContinue = (_store: Store | null | undefined): Carried | null => null;
export const continueSearch = (search: string): string => search;
