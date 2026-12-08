/**
 * Hit-stop and the impact frame (#263): a hard hit on the SDF-1 freezes the
 * game for an instant and flashes one ink impact frame, so a bad hit reads as
 * a bad hit without a damage bar. Light grazes never freeze.
 *
 * It layers on the shield's hit (core/collision/shield, #190 and #227): the
 * same debounced hit that sounds the crash and drains the shield, and only
 * when its strength is hard. The freeze adds nothing to the sim's clock: the
 * frozen frames are dropped, not caught up, so the craft resumes at the speed
 * it had (#54: a graze never stops the craft) and input after the freeze acts
 * at once.
 *
 * Counted in real frame time (the engine's frame delta), because the sim's
 * clock is what stands still. Engine-free so Guardian's stomps (#218) and the
 * city's breaks (#224) can call it too.
 *
 * Every value is a starting guess, to be dialled in by feel (Taste.md, pacing).
 */

export interface HitStopTuning {
	/** The shield hit strength (0.35-1, `hitStrength`) at and above which a hit is hard. */
	hardStrength: number;
	/** Sim time the freeze drops after the hit frame, ms. */
	freezeMs: number;
	/** The same under `prefers-reduced-motion`: shorter, and no flash. */
	reducedFreezeMs: number;
	/** How long the impact frame shows from the hit frame, ms: two frames at 60 Hz. */
	flashMs: number;
	/** The shortest gap between two freezes, ms: never in quick succession, never a strobe. */
	cooldownMs: number;
}

export const defaultHitStopTuning: HitStopTuning = {
	// hitStrength 0.8 is 90 m/s into the hull: near head-on at cruise (200 m/s
	// needs about 27 degrees into it), never a scrape along it.
	hardStrength: 0.8,
	freezeMs: 50,
	reducedFreezeMs: 25,
	flashMs: 30,
	cooldownMs: 600
};

export interface HitStop {
	/** Real time since the last stop began, ms; Infinity before the first. */
	readonly elapsed: number;
	/** That stop's freeze, ms. */
	readonly freezeMs: number;
	/** That stop's impact frame, ms; 0 under reduced motion. */
	readonly flashMs: number;
}

/** A float hair, so 3 frames of 1000/60 ms make 50. */
const SLACK = 1e-6;

export function createHitStop(): HitStop {
	return { elapsed: Infinity, freezeMs: 0, flashMs: 0 };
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
		flashMs: reducedMotion ? 0 : tuning.flashMs
	};
}

/** Call once at the start of every frame with the engine's raw frame delta. */
export function tickHitStop(stop: HitStop, rawMs: number): HitStop {
	if (!(rawMs > 0) || stop.elapsed === Infinity) return stop;
	return { ...stop, elapsed: stop.elapsed + rawMs };
}

/** Whether this frame adds nothing to the sim: everything holds still. */
export function hitStopFrozen(stop: HitStop): boolean {
	return stop.elapsed > 0 && stop.elapsed <= stop.freezeMs + SLACK;
}

/** Whether this frame shows the impact frame. */
export function hitStopFlash(stop: HitStop): boolean {
	return stop.elapsed < stop.flashMs - SLACK;
}

/** Its Experimental switch (#255) reads as `?impact=on`; off by default. */
export function pickHitStop(search: string): boolean {
	return new URLSearchParams(search).get('impact')?.trim().toLowerCase() === 'on';
}
