/**
 * Whether the player's gun pod arms controls and whether its continuous firing
 * loop (`engineSound.film.gun`) should sound on this frame (#3758).
 *
 * Extracted from `src/main.ts` so the audio gate can be checked directly
 * against `stepRun` without touching `armed` (which also drives the Fire button
 * and gamepad trigger).
 */
import { cardHolds } from '../biomeCard/card';
import { hallucinationDisarms } from '../earth/hallucination';
import { windowCutOn } from '../guardian/windowCut';
import { gunReady } from '../gun/gun';
import { gunCharged } from '../meters/meters';
import { canShootNow } from '../place/place';
import { capsOf } from '../playerMode';
import { flying, spaceGunReady, worldHeld, type Run, type RunRules } from '../run';

/**
 * Whether the gun pod's controls (Fire button, gamepad trigger, aim reticle)
 * are armed this frame. Stays true through cutscenes so hiding the Fire button
 * never drops a held trigger (#3758).
 */
export function gunPodArmed(run: Run, rules: RunRules, live: boolean): boolean {
	if (!live || !capsOf(run).gun || !canShootNow(run.places)) return false;
	// The Flowers of Life hallucination spell and its recovery disable combat (#3713).
	if (hallucinationDisarms(run.hallucination)) return false;
	return (
		(!rules.guardian?.space &&
			gunReady(run.mode, !!rules.guardian?.fighterAim) &&
			!!rules.guardian?.aim) ||
		spaceGunReady(run, rules)
	);
}

/**
 * Whether the gun pod's continuous fire loop (`engineSound.film.gun`) should
 * sound this frame (#3758): armed, trigger held, charged, and not held quiet
 * by a cutscene, biome card, ending, MIA, or both hands full (car/grapple).
 * Mirrors `stepRun` / `core/gun/step` so the pod never roars without firing.
 */
export function gunPodSoundOn(
	run: Run,
	rules: RunRules,
	state: {
		readonly armed: boolean;
		readonly firing: boolean;
		readonly audioEnded?: boolean;
	}
): boolean {
	if (!state.armed || !state.firing || state.audioEnded) return false;
	if (!flying(run.mission)) return false;
	if (cardHolds(run.card ?? null)) return false;
	if (run.death.mia || worldHeld(run, rules) || windowCutOn(run.windowCut, run.clock)) return false;
	if (rules.opening && run.opening && run.opening.phase !== 'yard') return false;
	if (run.mode?.carry || run.mode?.grip) return false;
	if (run.meters && !gunCharged(run.meters, rules.meters ?? undefined)) return false;
	return true;
}
