/** The trucks' part of `stepRun` (#2903): a typed stub. */
import type { TruckItem } from '../economy/economy';
import type { Run, RunRules, RunStep, StoreRefusal } from '../run';
import { shutTrucks, type Truck, type TruckTuning } from './trucks';

/** The trucks' rules, on Earth alone. */
export interface TruckRules {
	readonly tuning: TruckTuning;
	/** Their own code, as the garages' is: only a run on Earth loads it. */
	readonly code: typeof TRUCK_CODE;
	readonly at: readonly Truck[];
}

/** One line of what they sell. */
export interface TruckLine {
	readonly item: TruckItem;
	readonly level: { readonly now: number; readonly of: number } | null;
	readonly price: number | null;
}

export const truckNow = (_run: Run, _rules: RunRules): number | null => null;
export const truckLines = (_run: Run, _rules: RunRules): TruckLine[] => [];
export const truckRefusal = (_run: Run, _rules: RunRules, _item: TruckItem): StoreRefusal | null =>
	'closed';
export const trucksStep = (
	step: RunStep,
	_asked: readonly TruckItem[],
	_rules: RunRules
): RunStep => step;

export const TRUCK_CODE = { shutTrucks, truckNow, truckLines, truckRefusal, trucksStep } as const;
