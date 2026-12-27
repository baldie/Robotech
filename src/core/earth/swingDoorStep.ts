/**
 * The town's swing doors' part of `stepRun` (#3366; how one swings is
 * ./swingDoors): whoever walked, ran or rode into one this step, and the ones
 * still swinging. Last in the step, once everybody stands where it leaves them:
 * a door moves nobody, and nothing in the step answers to one.
 */
import { streetDoorsOf } from '../city/interior';
import type { CityLayout } from '../city/layout';
import type { Run, RunRules, RunStep } from '../run';
import type { TownDoor } from './swingDoors';

/** The swing doors' rules, on Earth alone. */
export interface SwingDoorRules {
	/** Their own code, as the garages' is: only a run on Earth loads it. */
	readonly code: typeof SWING_DOOR_CODE;
	/** Every street door of the town, in `SwingDoor.at`'s order. */
	readonly at: readonly TownDoor[];
}

/** Every door of `layout`'s houses that has leaves: a party wall's doorway (#1065) stands open. */
export const townDoors = (layout: CityLayout): TownDoor[] =>
	layout.buildings.flatMap((_, building) =>
		streetDoorsOf(layout, building)
			.filter((d) => d.street && d.party === undefined)
			.map((door) => ({ building, door }))
	);

/** A stub: no door moves yet. */
const swung = (_was: Run, step: RunStep, _rules: RunRules): RunStep => step;

/** What `RunRules.swingDoors` brings with it, for `stepRun`. */
export const SWING_DOOR_CODE = { swung } as const;
