/**
 * Car hazard lights (#807): a dented car whose alarm is sounding (#430) blinks
 * its own lamps amber, front and back, in time with the alarm, so you can see
 * down the street which car is wailing. When the alarm stops, runs out, or the
 * car is finished off or blown up (#479), the lamps stop with it. A whole car
 * does nothing (#331).
 *
 * Engine-free and stateless: whether a car's hazards are lit is read off the
 * alarm itself (core/audio/carAlarm `Sounding`) and the run's clock. The lamps
 * are the car's own (core/city/carPaint `paintTags`, its lit vertices); render/city/propShader
 * lights them. Nothing here changes the game: it only looks.
 *
 * Colour and brightness are colour-lighting guesses (#256), logged in Taste.md.
 */
import loops from '../../../assets/audio/sfx/loops.json';
import { alarmClip, type AlarmClip, type Sounding } from '../audio/carAlarm';

export const HAZARDS = {
	/**
	 * Blinks per loop of the alarm's recording. Each loop is a whole number of
	 * the alarm's warbles (tools/audio/sfx-loops ALARM_LOOPS), so three blinks a
	 * loop lands every blink on the sound's rhythm: 1.58 and 1.64 a second, a
	 * car's hazards.
	 */
	blinksPerLoop: 3,
	/** The share of each blink the lamps are lit. */
	duty: 0.5,
	/**
	 * The lamps' amber while lit, display RGB, drawn unbanded so it holds in
	 * shade and just touches the bloom: a lamp, not a glow over the street.
	 */
	amber: [1, 0.62, 0.12]
} as const;

/** Seconds of one loop of `clip` as it plays (assets/audio/sfx/loops.json). */
export function loopSeconds(clip: AlarmClip): number {
	return loops[clip].end - loops[clip].start;
}

/**
 * Whether the hazards of the car sounding `s` are lit at `now` (ms of the run's
 * clock): lit from the moment the alarm goes off, as the sound starts its loop.
 */
export function hazardLit(s: Sounding<unknown>, now: number): boolean {
	const period = (loopSeconds(alarmClip(s.at)) * 1000) / HAZARDS.blinksPerLoop;
	const t = (now - s.since) / period;
	return t - Math.floor(t) < HAZARDS.duty;
}

/** The cars among those `sounding` whose hazards are lit at `now`. */
export function hazardsLit<K>(sounding: readonly Sounding<K>[], now: number): Set<K> {
	const out = new Set<K>();
	for (const s of sounding) if (hazardLit(s, now)) out.add(s.key);
	return out;
}

/**
 * Car hazard lights (#807): off until David has played them, switched on in
 * Options > Experimental (core/experiments), whose word is `?hazards=on`.
 * `?hazards=off`, or no word, leaves them off. A `view` switch: it changes
 * only what a dented car shows, never the rules.
 */
export function pickHazards(search: string): boolean {
	const raw = new URLSearchParams(search).get('hazards')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}
