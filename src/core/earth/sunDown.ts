/**
 * The sun goes down as you fight (#4264, standard since #4344; David, #4318):
 * which light each wave on Earth is fought in, and how far the change to the next
 * has come in the lull between.
 *
 * David, 2026-12-31: "for endless wave go 1 -> 2 ->3 -> 2 -> 1 and keep looping so
 * they're not stuck in the dark".
 *
 * It is read off the waves' own record and nothing else, so everyone in a shared
 * world has the same light. A light is a number, 0 the afternoon, 1 gold, 2 sunset,
 * and between two of them in a lull: the looks themselves are the view's
 * (render/city/townLight `TOWN_LIGHTS`). No rule reads any of it.
 *
 * Engine-free. Taste call (pacing, colour-lighting): kept by David (#4318, #4344).
 */
import { clamp } from '../math';
import type { Waves } from '../waves/waves';

/** `?sundown=off` (`view`, by the link only, #4344): holds the afternoon all run. */
export function pickSunDown(search: string): boolean {
	return new URLSearchParams(search).get('sundown')?.trim().toLowerCase() !== 'off';
}

export const SUN_DOWN = {
	/** How long the change takes (ms): done well before the lull (`INVID_WAVES.quietMs`) is. */
	changeMs: 45_000,
	/** A lull ended early (Ready): what is left of a whole change takes at most this long (ms), over while the next wave is still in the sky. */
	hurryMs: 4000
} as const;

/** The light of each of the run's eight waves (#4358, Scout's pick): the afternoon, gold from the fourth, sunset for the last two. */
const RUN = [0, 0, 0, 1, 1, 1, 2, 2] as const;
/** ...and of the endless ones after them, back up out of the sunset and down again, over and over. */
const ROUND = [1, 0, 1, 2] as const;

/** The light wave `index` is fought in, 0 the first. */
export const lightOfWave = (index: number): number =>
	RUN[Math.max(0, Math.floor(index))] ?? ROUND[(Math.floor(index) - RUN.length) % ROUND.length]!;

/** The light the waves' record asks for now: a wave's own all through it and after a win, and on its way to the next one's in the lull. */
export function lightWanted(
	waves: Pick<Waves, 'index' | 'phase' | 'phaseMs'> | null | undefined
): number {
	if (!waves) return 0;
	const from = lightOfWave(waves.index);
	if (waves.phase === 'fighting' || waves.phase === 'won') return from;
	const k = clamp(waves.phaseMs / SUN_DOWN.changeMs, 0, 1);
	return from + (lightOfWave(waves.index + 1) - from) * k * k * (3 - 2 * k);
}

/** What is lit now, and when that was. */
export interface SunNow {
	readonly light: number;
	readonly index: number;
	/** The run's clock, ms. */
	readonly clock: number;
}

/**
 * The light a moment on from `was`. It follows `lightWanted`, and hurries after it when
 * the lull was cut short, never jumping; but a run just begun, or begun again, or a world
 * just joined, starts in its own.
 */
export function sunStep(
	was: SunNow | null,
	waves: Waves | null | undefined,
	clock: number
): SunNow {
	const index = waves?.index ?? 0;
	const wanted = lightWanted(waves);
	const anew = !was || clock < was.clock || index < was.index || index > was.index + 1;
	if (anew) return { light: wanted, index, clock };
	const most = (clock - was.clock) / SUN_DOWN.hurryMs;
	return { light: was.light + clamp(wanted - was.light, -most, most), index, clock };
}
