/**
 * The Cyclone's armour (#2915) in `stepRun`: the change, its walk, its guns and
 * the blows it takes. The rules are ./armour's; the order is `stepRun`'s own.
 */
import type { Burst } from '../missile/missile';
import type { BlasterShot } from '../onfoot/blaster';

/** What it did this step (`RunStep.armour`). */
export interface ArmourEvent {
	/** It started to fold round its rider, or back into a motorcycle. */
	readonly change?: 'up' | 'down';
	/** A foot came down. */
	readonly footfall?: true;
	/** It took a blow meant for its rider. */
	readonly hurt?: true;
	/** The gun's round, and its heat's sound. */
	readonly shot?: BlasterShot;
	readonly cue?: 'overheat' | 'dry';
	/** Missiles that left the forearms, whether a salvo began, and where each that burst did. */
	readonly launched?: number;
	readonly salvo?: true;
	readonly bursts?: readonly Burst[];
}
