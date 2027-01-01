/**
 * MIA silences the world (#637): when the MIA screen appears (core/death,
 * ui/hud/mia), every environmental sound fades out, and the next run brings
 * it back. The radar, the car alarms, the city's bed, the foes, the guns and
 * impacts, glass, collapse, trees and the SDF-1's alarm all play
 * through the two contexts' masters (ui/engineAudio, ui/shieldAudio), which
 * the hush takes down with the mute. The killing blow's own explosion plays
 * past it: it is the MIA's sound. Music is not the world's: the soundtrack,
 * Minmei's song and the hallucination's each fade out over five seconds (#4287).
 *
 * Standard; `?miahush=off` is the kill switch.
 */

/** Seconds the world takes to fall silent, or to come back: short, never a click. */
export const MIA_HUSH_S = 0.15;

/** The time constant that gets a setTargetAtTime glide ~95% of the way in MIA_HUSH_S. */
export const MIA_HUSH_TAU = MIA_HUSH_S / 3;

/** Whether the world is hushed: the MIA screen is up (`msSinceMia` not null) and the hush is on. */
export function miaHushed(on: boolean, msSinceMia: number | null): boolean {
	return on && msSinceMia !== null;
}

/** The master's level: nothing muted or hushed, else full. */
export function masterLevel(muted: boolean, hushed: boolean): 0 | 1 {
	return muted || hushed ? 0 : 1;
}

/** `?miahush=off` (or 0, false) turns it off; anything else leaves it on. */
export function pickMiaHush(search: string): boolean {
	const raw = new URLSearchParams(search).get('miahush')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
