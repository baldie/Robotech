/**
 * How each sound is encoded (#1187 step 2): Vorbis quality, AAC bitrate and
 * channel count, one default and a per-file override in sfx-loops.ts.
 *
 * ENCODE_DEFAULT reproduces the encodes that shipped before #1187 exactly:
 * nothing lossy changes until David answers the listening card, and then only
 * ENCODE_DEFAULT moves (to one of CARD_PRESETS). Encodes are always made from
 * the WAV masters, never from a shipped file, so the loss never compounds.
 */
import { mono, type Pcm } from './loops';

export interface EncodeSettings {
	/** libvorbis `-q:a`. */
	readonly vorbisQ: number;
	/** AAC `-b:a`, kb/s. */
	readonly aacKbps: number;
	/**
	 * `keep`: the master's channels. `mono`: folded to one. `auto`: folded when
	 * stereoIsRedundant says the width adds nothing.
	 */
	readonly channels: 'keep' | 'mono' | 'auto';
}

/** Today's encodes, byte for byte: Vorbis q5 (about 160 kb/s), AAC 160k, channels as supplied. */
export const ENCODE_DEFAULT: EncodeSettings = { vorbisQ: 5, aacKbps: 160, channels: 'keep' };

/**
 * The listening card's options (#1187): A is today. Music has no setting
 * here: it is not encoded by this pipeline (see the card).
 */
export const CARD_PRESETS = {
	a: ENCODE_DEFAULT,
	b: { vorbisQ: 3, aacKbps: 112, channels: 'auto' },
	c: { vorbisQ: 2, aacKbps: 96, channels: 'auto' }
} as const satisfies Record<string, EncodeSettings>;

/** ffmpeg's codec arguments for the two files every sound ships as. */
export function encodings(
	s: EncodeSettings
): readonly { readonly ext: 'ogg' | 'm4a'; readonly args: readonly string[] }[] {
	return [
		{ ext: 'ogg', args: ['-c:a', 'libvorbis', '-q:a', String(s.vorbisQ)] },
		{ ext: 'm4a', args: ['-c:a', 'aac', '-b:a', `${s.aacKbps}k`, '-movflags', '+faststart'] }
	];
}

/** Above this left/right correlation, stereo is taken to add nothing. */
export const MONO_CORRELATION = 0.98;
/** Or when the side channel sits this many dB under the mid. */
export const MONO_SIDE_DB = 30;

/**
 * Whether `pcm`'s width adds nothing (#1187): its channels correlate above
 * MONO_CORRELATION, or its side (L-R) is MONO_SIDE_DB under its mid (L+R).
 * A mono or silent clip is redundant by definition.
 */
export function stereoIsRedundant(pcm: Pcm): boolean {
	if (pcm.channels.length < 2) return true;
	const [l, r] = pcm.channels as [Float32Array, Float32Array];
	let ll = 0,
		rr = 0,
		lr = 0,
		mid = 0,
		side = 0;
	for (let i = 0; i < l.length; i++) {
		const a = l[i]!,
			b = r[i]!;
		ll += a * a;
		rr += b * b;
		lr += a * b;
		mid += (a + b) * (a + b);
		side += (a - b) * (a - b);
	}
	if (ll === 0 && rr === 0) return true;
	if (ll === 0 || rr === 0) return false;
	const correlation = lr / Math.sqrt(ll * rr);
	const sideDb = 10 * Math.log10(side / mid);
	return correlation > MONO_CORRELATION || sideDb < -MONO_SIDE_DB;
}

/** `pcm` with the channel count `s` asks for. */
export function withChannels(pcm: Pcm, s: EncodeSettings): Pcm {
	if (pcm.channels.length < 2 || s.channels === 'keep') return pcm;
	if (s.channels === 'mono' || stereoIsRedundant(pcm)) return mono(pcm);
	return pcm;
}

/** One sound's settings: the default with its own override on top. */
export function settingsFor(
	override: Partial<EncodeSettings> | undefined,
	base: EncodeSettings = ENCODE_DEFAULT
): EncodeSettings {
	return { ...base, ...override };
}
