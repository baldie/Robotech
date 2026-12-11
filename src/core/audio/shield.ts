/**
 * The shield hit (#190): a one-shot on every graze hit (core/collision/shield
 * touchShield), played by src/ui/shieldAudio.ts.
 *
 * Placeholder sound until David picks one: SpritePilot's "Shield hit", CC0.
 */

/*
 * Taste call (taste:audio). The recording measures -17.9 LUFS over its 1 s,
 * peaking at -5.5 dBFS. At 0.45 (-6.9 dB) a full-strength hit sits about level
 * with the jet loop (about -22 LUFS), under the catapult's kick (0.6), so it
 * reads as a jolt over the engine and does not bury it. `?shield=off` silences it.
 */
export const SHIELD_HIT_GAIN = 0.45;

/**
 * The gain for a hit of `strength` (0-1, core/collision/shield hitStrength).
 * Eased, so a glancing hit is softer by a few dB, not lost.
 */
export function shieldHitGain(strength: number): number {
	if (!(strength > 0)) return 0;
	return SHIELD_HIT_GAIN * Math.min(1, strength) ** 0.7;
}

/*
 * The shield-down warning (#227, #235 verdict B): a hit with the shield down
 * sounds it, over the hit. A placeholder synthesised in the page, two short
 * square beeps like the Cel cockpit's warning panel, until David picks one
 * (taste:audio). Square waves are loud for their gain: 0.12 sits under the hit.
 */
export const WARNING = {
	hz: 880,
	gain: 0.12,
	/** Each beep, then the gap after it, seconds. */
	beep: 0.08,
	gap: 0.06
} as const;

/*
 * The protoculture pickup's chime (#361): two soft sine notes a fifth apart
 * (A5, then E6), synthesised in the page like the warning above. A placeholder
 * until David picks one (taste:audio, a guess). Far under the engine: 0.1.
 */
export const CHIME = {
	notes: [880, 1318.5],
	gain: 0.1,
	/** Seconds between the notes, and how long each rings. */
	gap: 0.09,
	ring: 0.35
} as const;

/*
 * The shield starting to refill, out of the fight (#692): the pickup chime's
 * synth reused, so no new file, as three notes rising up an A major triad
 * (A4, C#5, E5), lower and quicker than the pickup's fifth so the two do not
 * read as one. A placeholder until David picks one (taste:audio, a guess).
 * Under the chime: 0.08.
 */
export const RECHARGE = {
	notes: [440, 554.37, 659.25],
	gain: 0.08,
	gap: 0.07,
	ring: 0.3
} as const;

/*
 * The protoculture radar's blip (#415): David's own radar_blip.wav, encoded
 * with the city's 4 dB of headroom (tools/audio/sfx-loops). On foot each ping
 * that finds a pickup sounds it; in the Veritech it repeats near a building
 * that hides one. Played at his level, through the shield's master, so the
 * sound mute covers it.
 */
export const BLIP = {
	gain: 1
} as const;
