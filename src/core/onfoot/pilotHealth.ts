/**
 * The Earth rider's own health (#3739, #4072): what they have been hurt, and
 * how it mends. A plain record on the run, stepped on the fixed tick, whatever
 * they are on: afoot, in the saddle or in the Cyclone's armour, so changing
 * between them neither mends nor marks anybody. What they look like for it is
 * drawn from `pilotHarm` alone (render/city/riderSmudges).
 */

/** Pilot harm and post-hit invincibility on Earth (#3739). */
export interface PilotHurt {
	/** Fraction of pilot health lost (0..1); reaching 1 is MIA. */
	readonly damage: number;
	/** Sim clock (ms) until which the player is invincible across all attackers; 0 for none. */
	readonly safeUntil: number;
	/** Sim clock (ms) from which it mends (#4072): put off by every hurt. Absent: now. */
	readonly healsAt?: number;
}

/** How it mends (#4072). A guess (Taste.md, pacing): out of a fight, a claw's third is gone in some 16 s. */
export const HEAL = {
	/** Unhurt this long (ms) before it starts. */
	waitMs: 6000,
	/** From all but lost to whole (ms). */
	fullMs: 30_000
} as const;

/** How much of their health the pilot has lost: 0 whole .. 1. */
export const pilotHarm = (run: { readonly pilotHurt?: PilotHurt }): number =>
	run.pilotHurt?.damage ?? 0;

/** `run` a step of `dtMs` on, its pilot mended by it if nothing has hurt them lately. */
export function healed<R extends { readonly clock: number; readonly pilotHurt?: PilotHurt }>(
	run: R,
	dtMs: number
): R {
	const { pilotHurt } = run;
	if (!pilotHurt || !(pilotHurt.damage > 0) || run.clock < (pilotHurt.healsAt ?? 0)) return run;
	const damage = Math.max(0, pilotHurt.damage - dtMs / HEAL.fullMs);
	return { ...run, pilotHurt: { ...pilotHurt, damage } };
}
