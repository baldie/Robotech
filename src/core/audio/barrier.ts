/**
 * The SDF-1's pinpoint barrier crackle (#2141): a quiet, distant-filtered
 * discharge pulse and low thump as Zentraedi bolts splash against the barrier
 * disc over the Prometheus deck. Played through `src/ui/shieldAudio.ts` so it
 * shares the master SFX bus, mute, and MIA hush.
 */

/**
 * Peak gain at reference distance (taste:audio, a guess): sits softly under
 * Battle Stations and AMBIENCE_GAIN (-41 LUFS) so it never competes with
 * catapult.wav at launch.
 */
export const BARRIER_HIT_GAIN = 0.08;

/** Metres: full gain within this distance (the Prometheus deck sits ~600–900 m from the chest disc). */
export const BARRIER_REF_DIST = 600;

/** Metres: silent at or beyond this distance as the player flies out into space. */
export const BARRIER_MAX_DIST = 3500;

/**
 * Seconds between barrier discharge voices: a burst's bolts land over ~0.85 s,
 * so 1.5 s rate-limits to one voice per burst while allowing the next burst
 * 5–9 s later.
 */
export const BARRIER_HIT_GAP_S = 1.5;

/**
 * Distance-attenuated gain for a barrier impact `distance` metres from the
 * listener; 0 beyond `BARRIER_MAX_DIST` or for invalid distances.
 */
export function barrierHitGain(distance: number): number {
	if (!Number.isFinite(distance) || distance < 0 || distance >= BARRIER_MAX_DIST) return 0;
	if (distance <= BARRIER_REF_DIST) return BARRIER_HIT_GAIN;
	const t = (distance - BARRIER_REF_DIST) / (BARRIER_MAX_DIST - BARRIER_REF_DIST);
	const falloff = 1 - t;
	return BARRIER_HIT_GAIN * falloff * falloff;
}

/**
 * Whether a barrier discharge at `now` (seconds) may sound, the last one
 * having started at `last` (null: none yet). A clock that went back (a new
 * context) lets it through.
 */
export function barrierHitDue(last: number | null, now: number): boolean {
	if (last === null) return true;
	const since = now - last;
	return !(since >= 0 && since < BARRIER_HIT_GAP_S - 1e-9);
}

/**
 * `?barrieraudio=on` (or 1, true): `view`. Opts into the SDF-1 pinpoint
 * barrier crackle over the deck (#2141); off by default until David turns it on.
 */
export function pickBarrierAudio(search: string): boolean {
	const raw = new URLSearchParams(search).get('barrieraudio')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}
