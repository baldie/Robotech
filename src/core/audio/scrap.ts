/**
 * Salvaging scrap on Earth, heard (#3465): David's own recordings in place of
 * #3438's synthesised taps and clatter. Engine-free: every clip's loudness,
 * non-repeating take order for the two working loops and three clatter takes,
 * and stream grouping for scrap pieces flying into the pilot's bag.
 * `src/ui/scrapAudio` plays what this says on the engine's main bus (`bus.out`),
 * so Sound mute, hidden-tab suspend and MIA hush cover it while indoor walls
 * never muffle what happens at the pilot's hands.
 *
 * Loaded with the sounds, on Earth only (never in Macross City or space). Uses
 * type-only imports from `../run` so it never splits `core/run` out of the
 * first load's chunk (#1432).
 *
 * Missing takes compared with the ticket's suggestions: `earth_salvage_done_1`
 * and additional `earth_scrap_pickup` takes have not arrived yet; adding them
 * to `SCRAP_ONESHOTS` and the take arrays below plugs straight into the
 * non-repeating rotation.
 *
 * Taste call (taste:audio): the sounds are David's; the target levels, fades
 * and pickup stream cooldown are guesses, not yet heard by him.
 */
import type { RunStep } from '../run';

/**
 * Shipped working loops (`assets/audio/sfx/earth_salvage_loop_*.ogg`, mono,
 * block-aligned crossfade), measured with ffmpeg's ebur128 as heard on Web
 * Audio's stereo output (mono upmixed to stereo at unity): integrated loudness,
 * worst true peak across Ogg/AAC, and seamless loop length.
 * - `earth_salvage_loop_1`: 4.693 s loop (0.307 s fade of 5.000 s master;
 *   -28.5 LUFS Ogg / -28.4 AAC; true peak -8.7 Ogg / -8.3 AAC; seam 0.06).
 * - `earth_salvage_loop_2`: 5.589 s loop (0.411 s fade of 6.000 s master;
 *   -27.2 LUFS Ogg / -27.2 AAC; true peak -3.6 Ogg / -3.6 AAC; seam 0.01).
 */
export const SCRAP_LOOPS = {
	earth_salvage_loop_1: { lufs: -28.5, peakDb: -8.3, seconds: 4.693 },
	earth_salvage_loop_2: { lufs: -27.2, peakDb: -3.6, seconds: 5.589 }
} as const;

/**
 * Shipped one-shots (`assets/audio/sfx/earth_salvage_done_*.ogg` and
 * `earth_scrap_pickup.ogg`), measured with ffmpeg's ebur128 as heard on Web
 * Audio's stereo output: integrated loudness, worst true peak across Ogg/AAC,
 * and auto-trimmed length.
 * - `earth_salvage_done_2`: 0.560 s stereo (0.000-0.560 s of 1.000 s;
 *   -21.3 LUFS Ogg / -21.1 AAC; true peak -1.6 Ogg / -1.5 AAC).
 * - `earth_salvage_done_3`: 0.745 s stereo (0.040-0.785 s of 1.000 s;
 *   -24.2 LUFS Ogg / -24.0 AAC; true peak -4.0 Ogg / -1.7 AAC).
 * - `earth_salvage_done_4`: 0.665 s stereo (0.000-0.665 s of 1.000 s, encoded
 *   -4 dB for AAC headroom; -19.8 LUFS Ogg / -19.0 AAC; true peak -2.9 Ogg / -0.8 AAC).
 * - `earth_scrap_pickup`: 0.995 s mono (0.000-0.995 s of 1.000 s;
 *   -21.3 LUFS Ogg / -21.1 AAC; true peak -2.9 Ogg / -2.6 AAC).
 */
export const SCRAP_ONESHOTS = {
	earth_salvage_done_2: { lufs: -21.3, peakDb: -1.5, seconds: 0.56 },
	earth_salvage_done_3: { lufs: -24.2, peakDb: -1.7, seconds: 0.745 },
	earth_salvage_done_4: { lufs: -19.8, peakDb: -0.8, seconds: 0.665 },
	earth_scrap_pickup: { lufs: -21.3, peakDb: -2.6, seconds: 0.995 }
} as const;

export const SCRAP_CLIPS = {
	...SCRAP_LOOPS,
	...SCRAP_ONESHOTS
} as const;

export type ScrapLoopClip = keyof typeof SCRAP_LOOPS;
export type ScrapOneShotClip = keyof typeof SCRAP_ONESHOTS;
export type ScrapClip = keyof typeof SCRAP_CLIPS;
export const SCRAP_CLIP_NAMES = Object.keys(SCRAP_CLIPS) as ScrapClip[];

export const SALVAGE_LOOP_TAKES: readonly ScrapLoopClip[] = [
	'earth_salvage_loop_1',
	'earth_salvage_loop_2'
];

export const SALVAGE_DONE_TAKES: readonly ScrapOneShotClip[] = [
	'earth_salvage_done_2',
	'earth_salvage_done_3',
	'earth_salvage_done_4'
];

export const SCRAP_PICKUP_TAKES: readonly ScrapOneShotClip[] = ['earth_scrap_pickup'];

export const SCRAP_AUDIO = {
	/**
	 * Target loudness at the ear (LUFS): tense working loop (-26) sits 12 LU
	 * over Earth's bed (-38) and 5 LU over footsteps (-31) while leaving room
	 * for approaching Invid footsteps (-25) and the noticed hum (-25). The
	 * clatter as parts come free (-23) lifts +3 LU as the reward, matching
	 * canister pickup (-23) while keeping worst-case true peak under 0 dBFS on
	 * both Ogg and AAC. The bag-catch (-24) matches Protoculture droplets (-24).
	 */
	lufs: {
		work: -26,
		done: -23,
		pickup: -24
	},
	/** Click-free fades (s) for starting and stopping the working loop. */
	workFadeInS: 0.025,
	workFadeOutS: 0.07,
	/**
	 * Seconds a scrap pickup stream holds before another play can start: a
	 * salvaged spot's 2-4 pieces arrive 60 ms apart (core/earth/scrap gapMs),
	 * so they share one crisp bag-catch sound rather than phasing or stacking.
	 */
	pickupGapS: 0.4,
	/** Short fade-out (s) when a fresh pickup cuts an earlier tail. */
	pickupCutS: 0.04
} as const;

/** Linear gain that lands `clip` at `targetLufs` on Web Audio's stereo output. */
export function scrapGain(clip: ScrapClip, targetLufs: number): number {
	return 10 ** ((targetLufs - SCRAP_CLIPS[clip].lufs) / 20);
}

/** Mixes an integer `pick` so consecutive steps don't lock into a 2-cycle on 3+ takes. */
function mixPick(pick: number): number {
	let x = (Math.trunc(pick) ^ 0x9e37_79b1) >>> 0;
	x = Math.imul(x ^ (x >>> 15), 0x85eb_ca6b) >>> 0;
	return (x ^ (x >>> 13)) >>> 0;
}

/**
 * Picks a take from `takes` without ever repeating `last` back to back when
 * `takes.length > 1`. Deterministic from `pick` (sim step / clock).
 */
export function nextScrapTake<T>(
	takes: readonly T[],
	last: number,
	pick: number
): { readonly clip: T; readonly index: number } {
	const n = takes.length;
	if (n <= 1) return { clip: takes[0]!, index: 0 };
	const mixed = mixPick(pick);
	if (last < 0 || last >= n) {
		const index = mixed % n;
		return { clip: takes[index]!, index };
	}
	const step = n === 2 ? 1 : 1 + (mixed % (n - 1));
	const index = (last + step) % n;
	return { clip: takes[index]!, index };
}

/** Last played take index per group (-1 before first play). */
export interface ScrapTurns {
	readonly loopTake: number;
	readonly doneTake: number;
	readonly pickupTake: number;
}

export const SCRAP_TURNS_IDLE: ScrapTurns = { loopTake: -1, doneTake: -1, pickupTake: -1 };

/** Whether scrap pieces arriving at `nowS` should trigger a fresh bag-catch play. */
export function scrapPickupDue(lastAtS: number | null, nowS: number): boolean {
	if (lastAtS === null || nowS < lastAtS) return true;
	return nowS - lastAtS >= SCRAP_AUDIO.pickupGapS - 1e-9;
}

/** One clip cue to play at a calibrated linear gain. */
export interface ScrapCue<C extends ScrapClip = ScrapClip> {
	readonly clip: C;
	readonly gain: number;
}

/** Picks the next non-repeating working loop take when a salvage hold starts. */
export function nextScrapLoop(
	turns: ScrapTurns,
	pick: number
): { readonly cue: ScrapCue<ScrapLoopClip>; readonly turns: ScrapTurns } {
	const next = nextScrapTake(SALVAGE_LOOP_TAKES, turns.loopTake, pick);
	return {
		cue: { clip: next.clip, gain: scrapGain(next.clip, SCRAP_AUDIO.lufs.work) },
		turns: { ...turns, loopTake: next.index }
	};
}

/** What one sim step's `scrap` event asks the player to play. */
export interface ScrapStepCues {
	/** True while the pilot is holding to work a wreck loose. */
	readonly working: boolean;
	/** Parts coming free at the end of a hold. */
	readonly done: ScrapCue<ScrapOneShotClip> | null;
	/** Scrap pieces caught in the bag (non-null only when `pickupDue` allows a play). */
	readonly pickup: ScrapCue<ScrapOneShotClip> | null;
	readonly turns: ScrapTurns;
}

export function scrapStepCues(
	scrap: RunStep['scrap'],
	turns: ScrapTurns,
	pick: number,
	pickupDue = true
): ScrapStepCues {
	if (!scrap) return { working: false, done: null, pickup: null, turns };
	const working = !!scrap.working;
	let doneTake = turns.doneTake;
	let done: ScrapCue<ScrapOneShotClip> | null = null;
	if (scrap.out) {
		const next = nextScrapTake(SALVAGE_DONE_TAKES, doneTake, pick);
		doneTake = next.index;
		done = { clip: next.clip, gain: scrapGain(next.clip, SCRAP_AUDIO.lufs.done) };
	}
	let pickupTake = turns.pickupTake;
	let pickup: ScrapCue<ScrapOneShotClip> | null = null;
	if ((scrap.got ?? 0) > 0 && pickupDue) {
		const next = nextScrapTake(SCRAP_PICKUP_TAKES, pickupTake, pick);
		pickupTake = next.index;
		pickup = { clip: next.clip, gain: scrapGain(next.clip, SCRAP_AUDIO.lufs.pickup) };
	}
	const nextTurns =
		doneTake === turns.doneTake && pickupTake === turns.pickupTake
			? turns
			: { ...turns, doneTake, pickupTake };
	return { working, done, pickup, turns: nextTurns };
}
