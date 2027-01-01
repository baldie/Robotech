/**
 * The player's guns and missiles as evidence (#4052, #4057), and what a round of theirs
 * meets. It reads what the step already says was fired, and works nothing out anew.
 *
 * A shot is two occurrences, the going off at the muzzle and the strike at the far end when
 * the round gets there, and neither says anything of the other. A press that fired nothing
 * has no `shot`, so it is none; a round spent in the air is the first alone. One that met
 * an Invid is too: that one knows, by its own path (core/run `applyHit`). A window it broke
 * is ./glass's, and what a missile does where it ends is ./blasts'.
 */
import type { BlasterShot } from '../../onfoot/blaster';
import { HEARS } from '../soldierStep';
import type { Fact } from './evidence';
import { brokeAt } from './glass';
import { NO_FACTS, ticksTill, type Producer, type Told } from './producers';

/** Guesses, to be tuned with the rest (./evidence `LIMITS`). */
export const HAND = {
	flash: { strength: 0.6, reach: 60 },
	bang: 0.6,
	pulse: 0.6,
	/** What it does to a wall or the ground: a tick, and a puff. */
	strike: { sight: { strength: 0.4, reach: 35 }, sound: { strength: 0.3, reach: 20 } }
} as const;

/** The Cyclone's guns in armour, and its missiles leaving. The saddle gun is as the hand blaster, but no Invid feels it. */
export const ARMOUR_GUN = {
	flash: { strength: 0.8, reach: 90 },
	bang: 0.7,
	strike: { sight: { strength: 0.5, reach: 45 }, sound: { strength: 0.4, reach: 30 } },
	launch: { flash: { strength: 0.6, reach: 70 }, sound: { strength: 0.6, reach: 60, of: 'shot' } }
} as const;

/** The round's far end, if it met the town there and not a window it broke. */
function strikeOf(
	key: string,
	shot: BlasterShot,
	channels: Fact['channels'],
	{ was, step }: Told
): readonly Fact[] {
	if (shot.lands !== 'world' || brokeAt(step, shot.to)) return NO_FACTS;
	const delay = ticksTill(was.clock + shot.travelMs, step.run);
	return [{ source: 'impact', key, at: shot.to, channels, ...(delay ? { delay } : {}) }];
}

/** The hand blaster, or the saddle gun, which the step tells in the same place. */
export const blasterFired: Producer = (told) => {
	const { blaster } = told.step;
	const shot = blaster?.shot;
	if (!shot) return NO_FACTS;
	const { ping, saddle } = blaster;
	const gun = saddle ? 'saddle' : 'hand';
	return [
		{
			source: 'weapon',
			key: `${gun}:muzzle`,
			at: shot.from,
			channels: {
				flash: HAND.flash,
				sound: { strength: HAND.bang, reach: HEARS.shot, of: 'shot' },
				...(ping ? { pulse: { strength: HAND.pulse, reach: ping.reach, of: 'shot' } } : {})
			},
			// A Scout has felt it and a Soldier has heard it already (core/run `pulsesOf`, ../soldierStep `noisesOf`).
			echo: ping ? ['pulse', 'sound'] : ['sound']
		},
		...strikeOf(`${gun}:strike`, shot, HAND.strike, told)
	];
};

/** The armour's guns, and its missiles as they leave its forearms: one report for all that go in one step. */
export const armourFired: Producer = (told) => {
	const { armour, run } = told.step;
	if (!armour?.shot && !armour?.launched) return NO_FACTS;
	const facts: Fact[] = [];
	const { shot } = armour;
	if (shot)
		facts.push(
			{
				source: 'weapon',
				key: 'armour:muzzle',
				at: shot.from,
				channels: {
					flash: ARMOUR_GUN.flash,
					sound: { strength: ARMOUR_GUN.bang, reach: HEARS.guns, of: 'shot' }
				},
				echo: ['sound']
			},
			...strikeOf('armour:strike', shot, ARMOUR_GUN.strike, told)
		);
	const { drive, foot } = run;
	if (armour.launched && foot) {
		const { x, y, z } = foot.position;
		const up = (drive && told.rules.drive?.tuning.classes[drive.cls].armour?.shoulder) ?? 0;
		facts.push({
			source: 'weapon',
			key: 'armour:launch',
			at: { x, y: y + up, z },
			channels: ARMOUR_GUN.launch,
			// A Royal Command Battloid has (../royalStep `shotsOf`).
			echo: ['sound']
		});
	}
	return facts;
};
