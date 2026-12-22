/**
 * The street's breakables in the run (#2425; multiplayer spec section 10,
 * phase 4a item 3). A typed stub: the props by id, and a street nothing breaks.
 */
import type { Sounding } from '../audio/carAlarm';
import type { Run, RunRules, RunStep } from '../run';
import type { Vec3 } from '../math';
import type { BreakKind, BrokenState } from './breakables';
import type { Placement } from './dressing';
import { goodsPlacements } from './evacuationGoods';
import type { CitySim } from './simCity';

type ByProp<T> = Readonly<Record<number, T>>;

/** The street this run: plain data by prop id. */
export interface Street {
	readonly breaks: {
		readonly down: ByProp<BrokenState>;
		readonly wounds: ByProp<number>;
		readonly gone: ByProp<'blown' | 'heap' | 'cleared'>;
	};
	readonly damage: { readonly fuses: readonly { readonly key: number }[] };
	readonly alarms: { readonly live: readonly Sounding<number>[] };
	readonly trips: readonly { readonly pole: number; readonly at: number }[];
}

/** What the street did this step. */
export interface StreetStep {
	readonly broke?: readonly { readonly id: number; readonly kind: BreakKind }[];
	readonly rang?: readonly number[];
	readonly sparks?: readonly Vec3[];
	readonly pops?: readonly number[];
	readonly blasts?: readonly { readonly id: number; readonly at: Vec3 }[];
	readonly lost?: number;
}

export class StreetSim {
	readonly breaks = { goneBy: (p: Placement): string | undefined => (p ? undefined : '') };
	constructor(readonly placements: readonly Placement[]) {}
	stand(street: Street | undefined, clock: number): void {
		void [street, clock];
	}
	step(was: Run, step: RunStep, rules: RunRules): RunStep {
		void [was, rules];
		return step;
	}
	readonly sounding = (): readonly Sounding<number>[] => [];
}

/** The street's props in `sim`, by id. */
export function streetProps(sim: CitySim): readonly Placement[] {
	return [
		...sim.dressing,
		...sim.evacuation.cars,
		...goodsPlacements(sim.evacuation.things),
		...sim.checkpointPieces
	];
}
