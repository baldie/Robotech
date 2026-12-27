/**
 * What the Cyclone's armour (#2915) looks and sounds like as it happens: core's
 * word (`RunStep.armour`) handed to the sounds, the booms and the shake the
 * Veritech and the pilot already have. Render only reads.
 */
import type { ArmourEvent } from '../core/drive/armourStep';
import type { Vec3 } from '../core/math';
import type { RunStep } from '../core/run';

/** Guesses (taste:audio, taste:pacing; Taste.md), not yet seen by David. */
export const ARMOUR_FELT = {
	/** Its footfall against a Battloid's: a man and a motorcycle. */
	step: 0.22,
	/** A blow it takes for its rider: the shake (m). */
	blow: 0.35,
	/** One of its missiles' blasts against the Veritech's: they burst metres off, not a block away. */
	boom: 0.45,
	/** And its flare and trail. */
	missile: 0.35
} as const;

export interface ArmourWireDeps {
	/** Its parts moving, for this many ms (#3298). */
	readonly change: (ms: number) => void;
	readonly footfall: (strength: number) => void;
	readonly launch: () => void;
	/** One bursting, `struck` on an Invid or on the street. */
	readonly burst: (at: Vec3, size: number, struck: boolean) => void;
	readonly blow: (shake: number) => void;
	/** The gun's bolt, flash and heat: the hand blaster's (blaster.wire). */
	readonly gun: (blaster: NonNullable<RunStep['blaster']>) => void;
}

export function armourSeen(event: ArmourEvent | undefined, to: ArmourWireDeps): void {
	if (!event) return;
	if (event.moves) to.change(event.moves);
	if (event.footfall) to.footfall(ARMOUR_FELT.step);
	if (event.hurt) to.blow(ARMOUR_FELT.blow);
	if (event.shot || event.cue)
		to.gun({
			...(event.shot ? { shot: event.shot } : {}),
			...(event.cue ? { cue: event.cue } : {})
		});
	if (event.salvo) to.launch();
	for (const { at, foe } of event.bursts ?? []) to.burst(at, ARMOUR_FELT.boom, foe !== undefined);
}
