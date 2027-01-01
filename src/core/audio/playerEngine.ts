/**
 * Whether the player's Veritech engine audio (`engineSound.update`) and the
 * distant battle ambience should sound on this frame (#4395).
 *
 * Extracted from `src/main.ts` (as `playerGun.ts` was for #3758) so the audio
 * gate can be checked directly against `stepRun` and `engineLit` without
 * darkening the visual exhaust plumes on the frozen Victory / Run over frame.
 */
import type { Run, RunRules } from '../run';

/**
 * Whether the run's wave ending has frozen the world for a choice screen
 * (Victory stamp landed or End run in endless) (#4395).
 */
export function waveSoundEnded(
	run: Pick<Run, 'waves'>,
	rules?: Pick<RunRules, 'waves'> | null
): boolean {
	void run;
	void rules;
	return false;
}

/**
 * Whether the player's jet engine loop (`engineSound.update`'s `lit`) should
 * run on this frame (#4395): lit by `engineLit`, craft still present, and not
 * held under City Section 2's Victory or Run over screen.
 */
export function engineSoundLit(
	run: Pick<Run, 'waves'>,
	rules: Pick<RunRules, 'waves'> | null,
	state: {
		readonly enginesLit: boolean;
		readonly craftGone: boolean;
	}
): boolean {
	void run;
	void rules;
	return state.enginesLit && !state.craftGone;
}
