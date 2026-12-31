// The colony in the pose viewer (#4065). Stub.
import type { RunRules } from '../../core/run';
import type { PoseTape } from './poseTape';

export interface ColonyShow {
	readonly what: string;
}
export const COLONY_REPLAYS: readonly string[] = [];
export const colonyShow = (what: string): ColonyShow | null => (void what, null);
export const colonyTape = (
	show: ColonyShow,
	seed: number,
	rulesOf: (words: string) => RunRules
): PoseTape | null => (void [show, seed, rulesOf], null);
