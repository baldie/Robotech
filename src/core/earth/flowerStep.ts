/** The Flowers of Life's part of `stepRun` (#3227): types and stubs for the tests. */
import type { Hold } from '../hold/hold';
import type { Run, RunRules } from '../run';
import type { Pulse } from './feel';
import { ripeFlowers, type FlowerTuning, type Patch } from './flowers';

export interface FlowerRules {
	readonly tuning: FlowerTuning;
	readonly code: typeof FLOWER_CODE;
	readonly at: readonly Patch[];
}

type Asked<T> = (run: Run, rules: RunRules) => T;
const pullOffer: Asked<'pull' | 'pickPull' | null> = () => null;
const pullHold: Asked<Hold | null> = () => null;
const tornPulses: Asked<Pulse[]> = () => [];

export const FLOWER_CODE = { ripeFlowers, pullOffer, pullHold, tornPulses } as const;
