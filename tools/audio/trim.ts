/**
 * Silence trimming for the one-shots (#1187). Pure functions over PCM, so they
 * are tested without ffmpeg; tools/audio/encode-sfx.ts does the file work.
 *
 * ElevenLabs clips, and many others, carry dead air at both ends: the cue
 * lands late and the player downloads silence. `autoTrimBounds` finds the
 * first and last stretch above a threshold, keeps a short pad before the
 * attack (transients survive) and a longer one after the tail (reverb
 * survives), and `cutOneShot` fades the cut edges so neither clicks.
 *
 * A hand-written `trim` on a one-shot (#850) always wins. Loops never come
 * here: their seams are built in loops.ts. Everything makes a derived copy;
 * David's WAV masters are never written.
 */
import type { Pcm } from './loops';

export interface AutoTrimOptions {
	/** RMS level, dBFS, at or below which a window counts as silence. */
	readonly thresholdDb: number;
	/**
	 * Or this many dB under the clip's peak, when that is lower: a quiet clip
	 * (the radar blip peaks at -19.8 dBFS) keeps a tail that is quiet only
	 * against full scale, and is played up in the game.
	 */
	readonly belowPeakDb: number;
	/** Seconds per RMS window. */
	readonly windowS: number;
	/** Seconds kept before the first window above the threshold. */
	readonly padBeforeS: number;
	/** Seconds kept after the last window above the threshold. */
	readonly padAfterS: number;
	/** Seconds over which a cut start fades in; inside padBeforeS, so the attack is untouched. */
	readonly fadeInS: number;
	/** Seconds over which a cut end fades out; inside padAfterS. */
	readonly fadeOutS: number;
}

/** The defaults #1187 asks for: about -50 dBFS over a short window, 10 ms before, 80 ms after. */
export const AUTO_TRIM: AutoTrimOptions = {
	thresholdDb: -50,
	belowPeakDb: 45,
	windowS: 0.005,
	padBeforeS: 0.01,
	padAfterS: 0.08,
	fadeInS: 0.005,
	fadeOutS: 0.02
};

/** A hand-written trim (#850): seconds into the master, faded at both ends. */
export interface ManualTrim {
	readonly from: number;
	readonly to: number;
	readonly fadeInS: number;
	readonly fadeOutS: number;
}

/**
 * The frames worth keeping, `[from, to)`: from a pad before the first window
 * whose RMS (loudest channel) is above the threshold to a pad after the last.
 * The threshold is thresholdDb, or belowPeakDb under the peak if lower.
 * The whole clip when it never rises above the threshold: a quiet sound is
 * kept, never emptied.
 */
export function autoTrimBounds(
	pcm: Pcm,
	options: AutoTrimOptions = AUTO_TRIM
): { from: number; to: number } {
	const n = pcm.channels[0]?.length ?? 0;
	const win = Math.max(1, Math.round(options.windowS * pcm.rate));
	let peak = 0;
	for (const x of pcm.channels) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]!));
	const threshold = Math.min(
		10 ** (options.thresholdDb / 20),
		peak * 10 ** (-options.belowPeakDb / 20)
	);
	const loud = (start: number) => {
		const end = Math.min(n, start + win);
		for (const x of pcm.channels) {
			let sum = 0;
			for (let i = start; i < end; i++) sum += x[i]! * x[i]!;
			if (Math.sqrt(sum / (end - start)) > threshold) return true;
		}
		return false;
	};
	let first = -1;
	for (let s = 0; s < n; s += win)
		if (loud(s)) {
			first = s;
			break;
		}
	if (first < 0) return { from: 0, to: n };
	let last = first;
	for (let s = Math.floor((n - 1) / win) * win; s > first; s -= win)
		if (loud(s)) {
			last = s;
			break;
		}
	const lastEnd = Math.min(n, last + win);
	return {
		from: Math.max(0, first - Math.round(options.padBeforeS * pcm.rate)),
		to: Math.min(n, lastEnd + Math.round(options.padAfterS * pcm.rate))
	};
}

/**
 * Frames `[from, to)` of `pcm`, faded in over `fadeIn` frames when `from` is
 * past the start and out over `fadeOut` when `to` is short of the end. An
 * edge left where it was is not faded, so a clip with nothing to cut comes
 * back sample for sample.
 */
function cut(pcm: Pcm, from: number, to: number, fadeIn: number, fadeOut: number): Pcm {
	const n = to - from;
	return {
		rate: pcm.rate,
		channels: pcm.channels.map((channel) =>
			Float32Array.from({ length: n }, (_, i) => {
				const g = Math.min(1, fadeIn ? i / fadeIn : 1, fadeOut ? (n - 1 - i) / fadeOut : 1);
				return channel[from + i]! * g;
			})
		)
	};
}

/** What a one-shot's encode starts from, and why. */
export interface OneShotCut {
	readonly pcm: Pcm;
	/** Seconds into the master the shipped clip starts and ends. */
	readonly from: number;
	readonly to: number;
	readonly how: 'manual' | 'auto' | 'whole';
}

/**
 * A one-shot's master as it ships: cut to its hand-written `trim` when it has
 * one (#850, always faded at both ends, as before #1187); left whole when
 * `autoTrim` is false (the game seeks into the file or loops it whole);
 * otherwise cut to autoTrimBounds.
 */
export function cutOneShot(
	pcm: Pcm,
	shot: { readonly trim?: ManualTrim; readonly autoTrim?: false },
	options: AutoTrimOptions = AUTO_TRIM
): OneShotCut {
	const n = pcm.channels[0]!.length;
	const seconds = (f: number) => f / pcm.rate;
	if (shot.trim) {
		const a = Math.round(shot.trim.from * pcm.rate);
		const b = Math.min(n, Math.round(shot.trim.to * pcm.rate));
		const fadeIn = Math.max(1, Math.round(shot.trim.fadeInS * pcm.rate));
		const fadeOut = Math.max(1, Math.round(shot.trim.fadeOutS * pcm.rate));
		return {
			pcm: cut(pcm, a, b, fadeIn, fadeOut),
			from: seconds(a),
			to: seconds(b),
			how: 'manual'
		};
	}
	if (shot.autoTrim === false) return { pcm, from: 0, to: seconds(n), how: 'whole' };
	const { from, to } = autoTrimBounds(pcm, options);
	if (from === 0 && to === n) return { pcm, from: 0, to: seconds(n), how: 'whole' };
	const fadeIn = from > 0 ? Math.max(1, Math.round(options.fadeInS * pcm.rate)) : 0;
	const fadeOut = to < n ? Math.max(1, Math.round(options.fadeOutS * pcm.rate)) : 0;
	return {
		pcm: cut(pcm, from, to, fadeIn, fadeOut),
		from: seconds(from),
		to: seconds(to),
		how: 'auto'
	};
}
