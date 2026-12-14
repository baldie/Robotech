/**
 * Muffled indoors (#719): with the pilot on foot and under a roof (the roam
 * brain's own indoor check, core/guide/roam `shelterOf`), the battle outside
 * goes low and dull through the walls. The world's outdoor sounds (the
 * intruder, the foes, the battle bed, the city's bed and breaks, car alarms,
 * glass on other buildings, the parked Veritech) play into the engine's
 * `outside` bus (ui/engineAudio), which crossfades from dry to a low-pass a
 * few dB down. What is in the pilot's own building stays clear: their steps,
 * the shutters, Minmei's song, the glass of its windows, and the film sounds
 * they set off by hand (#993, core/audio/film HEARD_NEAR: the disc's click,
 * the lift's chime, climbing out). A hit on it lands on
 * the `thump` bus instead, a low-shelf lift: heavy and close. The shield, the
 * UI cues and the soundtrack are untouched. Machines are never indoors.
 *
 * Standard since David kept it (#919, 2026-12-11); `?muffle=off` is the kill switch.
 * The numbers are guesses for David's ear (Taste.md, audio).
 */

export const MUFFLE = {
	/** The walls' low-pass corner (Hz): the card's 600-900 Hz. Guess. */
	cutoffHz: 750,
	/** The outside's level through the walls (dB), on top of the low-pass. Guess. */
	trimDb: -3,
	/** Seconds to go in or out: the card's "about a quarter of a second". Guess. */
	glideS: 0.25,
	/** The thump's low shelf on a hit on the pilot's own building: its corner (Hz) and lift (dB). Guess. */
	thumpHz: 200,
	thumpDb: 6
} as const;

/** The time constant that gets a setTargetAtTime glide ~95% of the way in MUFFLE.glideS. */
export const MUFFLE_TAU = MUFFLE.glideS / 3;

/** The outside bus's two paths: dry (the open street) and wet (through the walls). */
export function muffleMix(indoors: boolean): { dry: number; wet: number } {
	return indoors ? { dry: 0, wet: 10 ** (MUFFLE.trimDb / 20) } : { dry: 1, wet: 0 };
}

/** A building as the muffle reads it: its lot and its roof's height (core/guide/roam RoamBuilding). */
export interface ShelterBuilding {
	readonly lot: {
		readonly x0: number;
		readonly x1: number;
		readonly z0: number;
		readonly z1: number;
	};
	readonly top: number;
}

/** How far off its lot (m) a hit still counts as on the building: its walls stand at the lot's edge or inside it. */
const ON_M = 1;

/** Whether a hit at `at` landed on `b`: on its walls or its roof, not the street beside it. */
export function landsOn(b: ShelterBuilding, at: { x: number; y: number; z: number }): boolean {
	const { lot } = b;
	return (
		at.x >= lot.x0 - ON_M &&
		at.x <= lot.x1 + ON_M &&
		at.z >= lot.z0 - ON_M &&
		at.z <= lot.z1 + ON_M &&
		at.y <= b.top + ON_M
	);
}

/** Standard since David kept it (#919, 2026-12-11): `?muffle=off` is the kill switch. */
export function pickMuffle(search: string): boolean {
	const raw = new URLSearchParams(search).get('muffle')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
