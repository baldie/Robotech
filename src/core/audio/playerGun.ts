/**
 * Whether the player's gun pod arms controls and whether its continuous firing
 * loop (`engineSound.film.gun`) should sound on this frame (#3758).
 *
 * Extracted from `src/main.ts` so the audio gate can be checked directly
 * against `stepRun` without touching `armed` (which also drives the Fire button
 * and gamepad trigger).
 */
import { canShootNow } from '../place/place';
import { gunReady } from '../gun/gun';
import { capsOf } from '../playerMode';
import { spaceGunReady, type Run, type RunRules } from '../run';

/**
 * Whether the gun pod's controls (Fire button, gamepad trigger, aim reticle)
 * are armed this frame. Stays true through cutscenes so hiding the Fire button
 * never drops a held trigger (#3758).
 */
export function gunPodArmed(run: Run, rules: RunRules, live: boolean): boolean {
	if (!live || !capsOf(run).gun || !canShootNow(run.places)) return false;
	return (
		(!rules.guardian?.space &&
			gunReady(run.mode, !!rules.guardian?.fighterAim) &&
			!!rules.guardian?.aim) ||
		spaceGunReady(run, rules)
	);
}

/**
 * Whether the gun pod's continuous fire loop (`engineSound.film.gun`) should
 * sound this frame.
 */
export function gunPodSoundOn(
	run: Run,
	_rules: RunRules,
	state: {
		readonly armed: boolean;
		readonly firing: boolean;
		readonly audioEnded?: boolean;
	}
): boolean {
	return state.armed && !state.audioEnded && state.firing && !run.meters?.gunLocked;
}
