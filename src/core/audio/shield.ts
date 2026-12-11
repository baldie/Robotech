/**
 * The shield hit (#190, #720): a one-shot each time the shield absorbs a hit
 * on the player, a graze or enemy fire (core/collision/shield touchShield,
 * strikeShield), played by src/ui/shieldAudio.ts.
 *
 * The sound is David's own, `shields_hit.wav` (#720), shipped as
 * assets/audio/sfx/shield_hit: 0.69 s, 48 kHz stereo, a sharp strike decaying
 * to silence; -15.9 LUFS integrated, true peak -2.4 dBFS. Encoded as supplied.
 * It replaced SpritePilot's CC0 placeholder (-17.9 LUFS).
 */

/*
 * Taste call (taste:audio): the sound is David's; the level and the guard are
 * guesses, cheap to change. 0.36 (-8.9 dB) lands his file where the
 * placeholder sat at 0.45 (2 dB quieter, as his is 2 dB louder): a
 * full-strength hit about level with the jet loop (about -22 LUFS), under the
 * catapult's kick (0.6), a jolt over the engine that does not bury it.
 */
export const SHIELD_HIT_GAIN = 0.36;

/**
 * The gain for a hit of `strength` (0-1, core/collision/shield hitStrength).
 * Eased, so a glancing hit is softer by a few dB, not lost.
 */
export function shieldHitGain(strength: number): number {
	if (!(strength > 0)) return 0;
	return SHIELD_HIT_GAIN * Math.min(1, strength) ** 0.7;
}

/**
 * Seconds a hit's sound holds the shield's voice before another may start
 * (#720): enemy fire can land a hit on every fixed step (60 a second), and a
 * strike retriggered that fast is a buzz, not hits. Within it the next hit is
 * dropped; past it, it starts and the sounding one is cut (src/ui/shieldAudio).
 * About a tenth of a second keeps a burst reading as a rattle of strikes.
 */
export const SHIELD_HIT_GAP_S = 0.1;

/**
 * Whether a hit at `now` (seconds) sounds, the last one having started at
 * `last` (null: none yet). A clock that went back (a new context) lets it through.
 */
export function shieldHitDue(last: number | null, now: number): boolean {
	if (last === null) return true;
	const since = now - last;
	return !(since >= 0 && since < SHIELD_HIT_GAP_S - 1e-9);
}

/**
 * Whether a hit on the player plays the shield's sound (#720): only when the
 * shield absorbed it. With the shield down the hull takes it, and the
 * warning (WARNING below) sounds instead.
 */
export function shieldAbsorbed(hit: { readonly down: boolean }): boolean {
	return !hit.down;
}

/** `?shieldsfx=off` (or 0, false) silences the shield's hit sound alone; anything else leaves it on. */
export function pickShieldSfx(search: string): boolean {
	const raw = new URLSearchParams(search).get('shieldsfx')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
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
