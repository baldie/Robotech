/**
 * What the Cyclone's armour (#2915) looks and sounds like as it happens: core's
 * word (`RunStep.armour`) handed to the sounds, the booms and the shake the
 * Veritech and the pilot already have. Its own steps, landings, blows and skids
 * sound from ui/armourAudio.wire (#3448). Render only reads.
 */
import type { ArmourEvent } from '../core/drive/armourStep';
import type { Vec3 } from '../core/math';
import type { RunStep } from '../core/run';

/** Guesses (taste:audio, taste:pacing; Taste.md), not yet seen by David. */
export const ARMOUR_FELT = {
	/** A blow it takes for its rider: the shake (m). */
	blow: 0.35,
	/** Its jump's push against a Battloid's hop (#3299), and its shake (m). */
	jump: 0.6,
	push: 0.15,
	/** Coming down: speed (m/s, core's `legs.landFull`) at which the shake (m) reaches full. */
	landFull: 28,
	landShake: 0.4,
	/** One of its missiles' blasts against the Veritech's: they burst metres off, not a block away. */
	boom: 0.45,
	/** And its flare and trail. */
	missile: 0.35
} as const;

export interface ArmourWireDeps {
	/** Its parts moving, for this many ms (#3298), `way` into armour or back to the bike (#3447). */
	readonly change: (ms: number, way: 'up' | 'down') => void;
	/** Its back thrusters lit (#3299): how loud, and the shake (m). */
	readonly jump: (strength: number, shake: number) => void;
	/** Coming down from a jump or fall: the shake (m), normalized impact strength (0..1) and core's touchdown speed (m/s, #3695). */
	readonly land: (shake: number, strength: number, speed: number) => void;
	/** The first missile of a salvo leaving, its panels open (#4088). */
	readonly launch: () => void;
	/** A missile press while the next salvo loads (#3470): David's `empty_missiles`, once. */
	readonly empty: () => void;
	/** One bursting, `struck` on an Invid or on the street. */
	readonly burst: (at: Vec3, size: number, struck: boolean) => void;
	readonly blow: (shake: number) => void;
	/** The gun's bolt, flash and heat: the hand blaster's (blaster.wire). */
	readonly gun: (blaster: NonNullable<RunStep['blaster']>) => void;
}

export function armourSeen(event: ArmourEvent | undefined, to: ArmourWireDeps): void {
	if (!event) return;
	if (event.moves) to.change(event.moves, event.way ?? event.change ?? 'up');
	if (event.jumped) to.jump(ARMOUR_FELT.jump, ARMOUR_FELT.push);
	if (event.landed) {
		const hard = Math.min(1, event.landed / ARMOUR_FELT.landFull);
		to.land(ARMOUR_FELT.landShake * hard ** 2, hard, event.landed);
	}
	if (event.hurt) to.blow(ARMOUR_FELT.blow);
	if (event.shot || event.cue)
		to.gun({
			...(event.shot ? { shot: event.shot } : {}),
			...(event.cue ? { cue: event.cue } : {})
		});
	if (event.away) to.launch();
	if (event.empty) to.empty();
	// One that met theirs in the air is everybody's to see (#4532, `RunStep.intercepts`).
	for (const { at, foe, met } of event.bursts ?? [])
		if (met === undefined) to.burst(at, ARMOUR_FELT.boom, foe !== undefined);
}
