/**
 * The hand blaster's evidence (#4052), and the pattern for the other weapons' (#4057): it
 * reads what the step already says was fired and what that met, and works nothing out anew.
 *
 * A shot is two occurrences, the going off at the muzzle and the strike at the far
 * end, and neither says anything of the other. A press that fired nothing has no
 * `shot`, so it is none; a round spent in the air is the first alone. One that met an
 * Invid is too: that one knows, by its own path (core/run `applyHit`).
 */
import { HEARS } from '../soldierStep';
import type { Fact } from './evidence';
import { NO_FACTS, type Producer } from './producers';

/** Guesses, to be tuned with the rest (./evidence `LIMITS`). */
export const HAND = {
	flash: { strength: 0.6, reach: 60 },
	bang: 0.6,
	pulse: 0.6,
	/** What it does to a wall or the ground: a tick, and a puff. */
	strike: { sight: { strength: 0.4, reach: 35 }, sound: { strength: 0.3, reach: 20 } },
	/** ...and to a window. */
	pane: { sight: { strength: 0.6, reach: 50 }, sound: { strength: 0.6, reach: 40 } }
} as const;

export const handBlaster: Producer = ({ step: { blaster } }) => {
	const shot = blaster?.shot;
	// The Cyclone's saddle gun says it the same way, and is #4057's.
	if (!shot || blaster.saddle) return NO_FACTS;
	const { ping } = blaster;
	const facts: Fact[] = [
		{
			source: 'weapon',
			key: 'hand:muzzle',
			at: shot.from,
			channels: {
				flash: HAND.flash,
				sound: { strength: HAND.bang, reach: HEARS.shot, of: 'shot' },
				...(ping ? { pulse: { strength: HAND.pulse, reach: ping.reach, of: 'shot' } } : {})
			},
			// A Scout has felt it and a Soldier has heard it already (core/run `pulsesOf`, `noisesOf`).
			echo: ['pulse', 'sound']
		}
	];
	if (shot.lands === 'world')
		facts.push({
			source: 'impact',
			key: shot.pane === undefined ? 'hand:strike' : `pane:${shot.pane}`,
			at: shot.to,
			channels: shot.pane === undefined ? HAND.strike : HAND.pane
		});
	return facts;
};
