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
