/**
 * Zentraedi crossfire (#2742, Options > Experimental, off by default): a foe's
 * pulse round that stops on another foe's body hurts it, through core/run
 * `applyHit` as any weapon does. The rounds already stopped there (core/run
 * `amid`); with this on, each says whose body it was (`RoamShot.foe`).
 *
 * Nobody turns on anybody: the hit carries no `shooter`, so the one struck
 * learns nothing from it and hunts on. Pulse rounds only: the cannon's shells
 * and the boss's missiles stay as they are.
 *
 * Score: one brought down this way counts toward the run's kills like any
 * other (core/waves tallies every foe that falls), since the player set it up.
 * In a shared world it goes to the last player who hurt it, if anyone did: the
 * round names nobody, for whose doing it was is not known.
 *
 * Engine-free.
 */
import { slotOf, allFoes } from '../body/foes';
import { DAMAGE } from '../combat/damage';
import { applyHit, foesOf, type RunRules, type RunStep } from '../run';

export interface CrossfireTuning {
	/** What one pulse round takes off the foe it strikes, its shield first. */
	readonly damage: number;
}

/**
 * Half a gun pod round (David's #2742 A). Taste call (pacing): how it plays is
 * a guess, not yet seen by David.
 */
export const CROSSFIRE: CrossfireTuning = { damage: DAMAGE.round / 2 };

/** `?crossfire=on` (#2742), Options > Experimental: `sim`, it changes who a round hurts. Off by default. */
export function pickCrossfire(search: string): CrossfireTuning | null {
	const word = new URLSearchParams(search).get('crossfire')?.trim().toLowerCase();
	return word === 'on' ? CROSSFIRE : null;
}

/**
 * The foes' rounds this step on the foes they struck, just before the player's
 * guns. A foe already down, or still waiting above the ceiling, takes nothing,
 * as from the player's own (`foesOf`).
 */
export function crossfired(step: RunStep, rules: RunRules): RunStep {
	const t = rules.crossfire;
	const shots = step.intruderFire?.shots;
	if (!t || !shots?.length) return step;
	let { run } = step;
	for (const shot of shots) {
		if (shot.foe === undefined) continue;
		const slot = slotOf(allFoes(run), shot.foe);
		if (slot < 0 || !foesOf(run)[slot]) continue;
		run = applyHit(
			run,
			{
				victim: { kind: 'foe', id: shot.foe },
				damage: t.damage,
				// Its shield flares toward the gun; where it struck may lame a leg.
				source: shot.from,
				at: shot.to
			},
			rules
		).run;
	}
	return run === step.run ? step : { ...step, run };
}
