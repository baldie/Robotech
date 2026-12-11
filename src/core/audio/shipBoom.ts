/**
 * The boom of a hit on the SDF-1's hull outside (#743, core/city/shipHits),
 * heard through the hull in Macross City. No new sound: David's
 * heavy_concrete_damage, two octaves and a bit down and low-passed so only
 * its weight comes through, over a synthesised sub thump falling in pitch.
 * src/ui/shipHitAudio plays it on the engine's bus.
 *
 * It must never pass for #581's rumble before a building comes down (the
 * same clip at its own pitch, near, with the building_collapse after): this
 * is lower, slower, duller and the same wherever the pilot stands, with the
 * ceiling's lights as its giveaway.
 *
 * Taste call (taste:audio): every number a guess, not yet heard by David.
 */
export const SHIP_BOOM = {
	clip: 'heavy_concrete_damage',
	/** Its pitch: 0.42 of the recording, about an octave and a half down, and 2.4 times as long. */
	rate: 0.42,
	/** Its level into the filter (linear); the low-pass takes most of it. */
	gain: 0.75,
	/** The low-pass over it, Hz: the hull lets only the weight through. */
	lowpassHz: 220,
	/** Seconds it fades out over, from `fadeAtS` after it starts. */
	fadeAtS: 2.6,
	fadeS: 2.2,
	/** The sub: a sine falling `fromHz` to `toHz` over `sweepS`, up over `riseS`, down to 1/e every `decayS`. */
	sub: { fromHz: 48, toHz: 26, sweepS: 1.6, peak: 0.3, riseS: 0.04, decayS: 0.8, lengthS: 4 }
} as const;
