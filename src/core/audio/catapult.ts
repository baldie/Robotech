/**
 * The catapult's kick (#168): a one-shot played on the step the stroke starts
 * (core/run catapultFired), by src/ui/engineAudio.ts.
 */

/**
 * Where playback starts in catapult.wav, seconds. The recording opens on 30 ms
 * of near silence before the shuttle's hit; starting 10 ms short of it puts
 * the transient on the shudder's jolt without clipping its attack.
 */
export const CATAPULT_OFFSET = 0.02;

/*
 * Taste call (taste:audio). The recording measures -18.5 LUFS over its 1.5 s,
 * louder in its first quarter-second, peaking at -2.3 dBFS. At 0.6 (-4.4 dB)
 * it lands over the full-burner engine (the jet about -22 LUFS, the burner
 * about -19) as a hit, and the three together stay under full scale.
 * `?engine=` trims it with the engine, and `?engine=off` silences it too.
 */
export const CATAPULT_GAIN = 0.6;

/*
 * The doors shutting behind the craft (#200, `?autopilot=on`) reuse the
 * catapult's recording rather than a new file: played at 0.6 speed its hit
 * drops by nearly an octave and stretches to about 2.5 s, a heavy steel
 * closure rather than a shuttle. Taste call (taste:audio), same gain as the
 * launch. Played on the step the plates meet (core/run doorsShut).
 */
export const DOORS_RATE = 0.6;

/*
 * Guardian's footfalls and landings (#218, `?guardian=on`) reuse it too, lower
 * still: at 0.42 speed the shuttle's hit is a dull, heavy thump, well over an
 * octave down. Each plays at its own strength (core/guardian thudStrength).
 * Taste call (taste:audio), a placeholder like the doors.
 */
export const THUD_RATE = 0.42;
