/**
 * Hit-stop and the impact frame (#263): a hard hit on the SDF-1 holds the
 * frame for an instant and flashes one ink impact frame, so a bad hit reads as
 * a bad hit without a damage bar. Light grazes never freeze.
 *
 * It layers on the shield's hit (core/collision/shield, #190 and #227): the
 * same debounced hit that sounds the crash and drains the shield, and only
 * when its strength is hard.
 *
 * Screen only (#1604, card #1553 B): a shared world cannot stop for one
 * player, so the sim never does. It steps on at 60 Hz through the freeze:
 * foes, shots, timers and waves never pause. What holds is the player's own
 * screen: the last frame drawn stays up and the VFX hold, then the view eases
 * back onto the sim over `catchUpMs` (`hitStopCatchUp`) so it never jumps.
 *
 * Counted in real frame time (the engine's frame delta): it is the view's.
 * Engine-free so Guardian's stomps (#218) and the city's breaks (#224) can
 * call it too.
 *
 * Every value is a starting guess, to be dialled in by feel (Taste.md, pacing).
 */

import { frameDelta } from '../loop';

export interface HitStopTuning {
	/** The shield hit strength (0.35-1, `hitStrength`) at and above which a hit is hard. */
	hardStrength: number;
	/** Screen time the frame holds after the hit frame, ms; the sim steps on under it. */
	freezeMs: number;
	/** The same under `prefers-reduced-motion`: shorter, and no flash. */
	reducedFreezeMs: number;
	/** How long the impact frame shows from the hit frame, ms: two frames at 60 Hz. */
	flashMs: number;
	/** The shortest gap between two freezes, ms: never in quick succession, never a strobe. */
	cooldownMs: number;
	/** After the hold, ms the view takes to ease from the held frame back onto the sim (#1604). */
	catchUpMs: number;
}

export const defaultHitStopTuning: HitStopTuning = {
	// hitStrength 0.8 is 90 m/s into the hull: near head-on at cruise (200 m/s
	// needs about 27 degrees into it), never a scrape along it.
	hardStrength: 0.8,
	freezeMs: 50,
	reducedFreezeMs: 25,
	flashMs: 30,
	cooldownMs: 600,
	// Four frames at 60 Hz: the freeze's three frames of sim, made up without a jump.
	catchUpMs: 67
};

export interface HitStop {
	/** Real time since the last stop began, ms; Infinity before the first. */
	readonly elapsed: number;
	/** That stop's freeze, ms. */
	readonly freezeMs: number;
	/** That stop's impact frame, ms; 0 under reduced motion. */
	readonly flashMs: number;
	/** That stop's ease back onto the sim after the hold, ms. */
	readonly catchUpMs: number;
}

/** A float hair, so 3 frames of 1000/60 ms make 50. */
const SLACK = 1e-6;

export function createHitStop(): HitStop {
	return { elapsed: Infinity, freezeMs: 0, flashMs: 0, catchUpMs: 0 };
}

export function isHardHit(strength: number, tuning: HitStopTuning): boolean {
	return strength >= tuning.hardStrength - SLACK;
}

/**
 * A shield hit landed this frame. A hard one outside the cooldown starts a
 * stop; anything else returns `stop` unchanged.
 */
export function startHitStop(
	stop: HitStop,
	hit: { readonly strength: number },
	tuning: HitStopTuning,
	reducedMotion: boolean
): HitStop {
	if (!isHardHit(hit.strength, tuning)) return stop;
	if (stop.elapsed < tuning.cooldownMs - SLACK) return stop;
	return {
		elapsed: 0,
		freezeMs: reducedMotion ? tuning.reducedFreezeMs : tuning.freezeMs,
		flashMs: reducedMotion ? 0 : tuning.flashMs,
		catchUpMs: tuning.catchUpMs
	};
}

/** Call once at the start of every frame with the engine's raw frame delta. */
export function tickHitStop(stop: HitStop, rawMs: number): HitStop {
	if (!(rawMs > 0) || stop.elapsed === Infinity) return stop;
	return { ...stop, elapsed: stop.elapsed + rawMs };
}

/** Whether this frame holds on screen: the last frame drawn stays up (the sim steps on). */
export function hitStopFrozen(stop: HitStop): boolean {
	return stop.elapsed > 0 && stop.elapsed <= stop.freezeMs + SLACK;
}

/** One screen frame (#1604): the hit-stop ticked on, whether the screen holds, and the sim's time. */
export interface ScreenFrame {
	readonly stop: HitStop;
	/** The hit-stop holds this frame on screen. */
	readonly holdFrame: boolean;
	/** The screen and its VFX hold: the hit-stop's or the bench's hold (`?perf=hold`). */
	readonly frozen: boolean;
	/** The frame time fed to the fixed step: never cut by the hit-stop. */
	readonly simMs: number;
}

/**
 * The start of every frame (#1604): ticks the hit-stop on the engine's raw
 * delta and gives the sim its frame time, which only the menu's pause, the
 * bench's hold and the frame after a suspend (`discard`) take away (core/loop
 * `frameDelta`). The hit-stop holds the screen alone. main.ts calls this and
 * worldStep.test's headless frame does too, so the rule is tested where it runs.
 */
export function screenFrame(
	stop: HitStop,
	rawMs: number,
	s: { paused: boolean; held: boolean; discard: boolean }
): ScreenFrame {
	const next = tickHitStop(stop, rawMs);
	const holdFrame = hitStopFrozen(next);
	return {
		stop: next,
		holdFrame,
		frozen: holdFrame || s.held,
		simMs: frameDelta(rawMs, { paused: s.paused || s.held, discard: s.discard })
	};
}

/** Whether this frame shows the impact frame. */
export function hitStopFlash(stop: HitStop): boolean {
	return stop.elapsed < stop.flashMs - SLACK;
}

/**
 * After the hold (#1604), how much of the held view this frame still draws: 1
 * at the hold's end, eased out to 0 over `catchUpMs`, 0 otherwise. The view
 * mixes the held camera into the live one by it, so the frame never jumps.
 */
export function hitStopCatchUp(stop: HitStop): number {
	if (!(stop.catchUpMs > 0) || stop.elapsed === Infinity) return 0;
	const since = stop.elapsed - stop.freezeMs;
	if (since <= SLACK) return stop.elapsed > 0 ? 1 : 0;
	if (since >= stop.catchUpMs) return 0;
	const k = 1 - since / stop.catchUpMs;
	return k * k;
}
