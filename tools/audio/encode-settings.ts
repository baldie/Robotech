/**
 * How each sound is encoded (#1187 step 2): Vorbis quality, AAC bitrate and
 * channel count, one default and a per-file override in sfx-loops.ts.
 *
 * ENCODE_DEFAULT is David's pick on the listening card (#1221, verdict C):
 * Vorbis q2 and AAC 96k, folded to mono where the width adds nothing. The
 * three files C breaks carry their own `encode` in sfx-loops.ts, back at
 * today's setting for the codec that broke. Encodes are always made from the
 * WAV masters, never from a shipped file, so the loss never compounds.
 *
 * The music (MUSIC_ENCODE, about 128 kb/s) is encoded by
 * tools/audio/encode-music.ts, from a lossless master only.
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

/** The encodes before #1187: Vorbis q5 (about 160 kb/s), AAC 160k, channels as supplied. */
export const TODAY_BEFORE_1187: EncodeSettings = { vorbisQ: 5, aacKbps: 160, channels: 'keep' };

/** The listening card's options (#1221): A was today, C is David's pick. */
export const CARD_PRESETS = {
	a: TODAY_BEFORE_1187,
	b: { vorbisQ: 3, aacKbps: 112, channels: 'auto' },
	c: { vorbisQ: 2, aacKbps: 96, channels: 'auto' }
} as const satisfies Record<string, EncodeSettings>;

/** Every sound's setting unless it carries its own: David's C (#1221). */
export const ENCODE_DEFAULT: EncodeSettings = CARD_PRESETS.c;

/**
 * The songs, at about 128 kb/s (#1221 C): Vorbis q4 (nominally 128 kb/s) and
 * AAC 128k, channels as mixed.
 */
export const MUSIC_ENCODE: EncodeSettings = { vorbisQ: 4, aacKbps: 128, channels: 'keep' };

/**
 * A song's master must be lossless, beside the shipped files as
 * `<song>.<ext>`: re-encoding a shipped .ogg or .m4a would stack one lossy
 * pass on another (the card's note).
 */
export const MUSIC_MASTER_EXTS = ['wav', 'flac'] as const;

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

/**
 * The lossless master of `song` among `files` (a directory listing), or null:
 * a song with none keeps its shipped files as they are.
 */
export function musicMasterFor(song: string, files: readonly string[]): string | null {
	for (const ext of MUSIC_MASTER_EXTS) {
		const name = `${song}.${ext}`;
		if (files.includes(name)) return name;
	}
	return null;
}
