/**
 * How the soundtrack changes tracks (#4101): David's rules, in every biome.
 *
 * - Outside battle a change fades what plays to silence. Nothing overlaps, and
 *   the new track does not follow by itself.
 * - Battle crossfades: into it from whatever still sounds, and between tracks in it.
 * - Battle's end fades its music to silence.
 * - A track that ends is not looped or replaced.
 * - Once silent, a quiet interval: a change asked for during it is dropped, never
 *   kept for later. After it, only a new event starts a track.
 * - The player going MIA fades out all that sounds, a crossfade's two sides
 *   alike (#4287). Nothing starts until the next run.
 *
 * Pure: `ui/music.ts` steps it on frame time (the player's ears only, no game
 * state) and gives each voice an <audio> element. Which moment fits the run is
 * `./musicMoment`'s.
 */
export const MUSIC_MIX = {
	/** Every fade and crossfade (ms): David's number. */
	fadeMs: 5000,
	/**
	 * The least silence (ms) between two tracks. A guess (taste:audio), not yet
	 * heard by David. With the fade it must stay well under the city's 29 s
	 * between waves, or the next wave's music would be dropped.
	 */
	quietMs: 10_000,
	/** Most tracks sounding at once: battle music can change again mid-crossfade. */
	most: 3
} as const;

export interface MusicVoice {
	readonly id: number;
	readonly url: string;
	/** How far in it is, 0 silent to 1 full; `voiceGain` is what is heard. */
	readonly level: number;
	/** Change of `level` per ms: above 0 coming in, below 0 on its way out. */
	readonly perMs: number;
	/** It has served as battle music, so battle's end fades it. */
	readonly battle: boolean;
}

export interface MusicMix {
	readonly voices: readonly MusicVoice[];
	/** The voice that is staying, or null when all are leaving or none sounds. */
	readonly current: number | null;
	/** Silence still owed (ms) before an event may start a track. */
	readonly quietMs: number;
	readonly nextId: number;
}

export interface MusicRequest {
	/** The track that fits now, or null when there is none for it. */
	readonly url: string | null;
	readonly battle: boolean;
}

export const NO_MUSIC: MusicMix = { voices: [], current: null, quietMs: 0, nextId: 1 };

export const currentVoice = (mix: MusicMix): MusicVoice | null =>
	mix.voices.find((v) => v.id === mix.current) ?? null;

/** Equal-power curve, so a crossfade does not sag in the middle. */
export const fadeGain = (level: number): number => Math.sin((level * Math.PI) / 2);
export const voiceGain = (v: MusicVoice): number => fadeGain(v.level);

const leaving = (v: MusicVoice): MusicVoice =>
	v.perMs < 0 ? v : { ...v, perMs: -v.level / MUSIC_MIX.fadeMs };

/** All that sounds fades to silence, and nothing takes its place (#4287). */
export const fadeMusic = (mix: MusicMix): MusicMix => ({
	...mix,
	current: null,
	voices: mix.voices.map(leaving)
});

function add(mix: MusicMix, others: readonly MusicVoice[], url: string, battle: boolean): MusicMix {
	const fadeIn = others.length > 0;
	const voice: MusicVoice = {
		id: mix.nextId,
		url,
		level: fadeIn ? 0 : 1,
		perMs: fadeIn ? 1 / MUSIC_MIX.fadeMs : 0,
		battle
	};
	// Full up: the quietest of those leaving goes now.
	const kept = [...others].sort((a, b) => b.level - a.level).slice(0, MUSIC_MIX.most - 1);
	return { voices: [...kept, voice], current: voice.id, quietMs: 0, nextId: mix.nextId + 1 };
}

/** `voices` without some: the quiet interval starts when the last one goes. */
function left(mix: MusicMix, voices: readonly MusicVoice[]): MusicMix {
	return {
		...mix,
		voices,
		current: voices.some((v) => v.id === mix.current) ? mix.current : null,
		quietMs: voices.length === 0 && mix.voices.length > 0 ? MUSIC_MIX.quietMs : mix.quietMs
	};
}

/** A music event: the moment changed, or battle began or ended. */
export function requestMusic(mix: MusicMix, { url, battle }: MusicRequest): MusicMix {
	if (mix.voices.length === 0) {
		return url === null || mix.quietMs > 0 ? mix : add(mix, [], url, battle);
	}
	const current = currentVoice(mix);
	if (battle && url !== null) {
		const same =
			current?.url === url ? current : mix.voices.find((v) => v.url === url && v.level > 0);
		if (!same) return add(mix, mix.voices.map(leaving), url, true);
		// Already playing, or still on its way out: it stays, or comes back up.
		const perMs = same.perMs < 0 ? (1 - same.level) / MUSIC_MIX.fadeMs : same.perMs;
		return {
			...mix,
			current: same.id,
			voices: mix.voices.map((v) => (v === same ? { ...v, perMs, battle: true } : leaving(v)))
		};
	}
	if (current && !current.battle && current.url === url) return mix;
	return fadeMusic(mix);
}

/**
 * The player's own hand, not a game event: a launch, a restart, a song picked in
 * Settings (or one that would not play, replaced). It plays at once.
 */
export function swapMusic(mix: MusicMix, { url, battle }: MusicRequest): MusicMix {
	if (url === null) return { ...NO_MUSIC, nextId: mix.nextId };
	const others = battle ? mix.voices.filter((v) => v.id !== mix.current) : [];
	return add(mix, others, url, battle);
}

/** `dtMs` on: fades move, and silence counts down. */
export function stepMix(mix: MusicMix, dtMs: number): MusicMix {
	if (mix.voices.length === 0) {
		return mix.quietMs > 0 ? { ...mix, quietMs: Math.max(0, mix.quietMs - dtMs) } : mix;
	}
	if (mix.voices.every((v) => v.perMs === 0 && v.id === mix.current)) return mix;
	const voices = mix.voices
		.map((v) => {
			const level = Math.min(1, Math.max(0, v.level + v.perMs * dtMs));
			return { ...v, level, perMs: level === 1 && v.perMs > 0 ? 0 : v.perMs };
		})
		.filter((v) => v.id === mix.current || v.level > 0);
	return left(mix, voices);
}

/** A track played to its end. */
export function endVoice(mix: MusicMix, id: number): MusicMix {
	return left(
		mix,
		mix.voices.filter((v) => v.id !== id)
	);
}

/** A track that could not play: gone, and no silence is owed for it. */
export function failVoice(mix: MusicMix, id: number): MusicMix {
	return { ...endVoice(mix, id), quietMs: mix.quietMs };
}

/** Every fade over now, for when none can be heard or run (a hidden tab draws no frames). */
export function settleMix(mix: MusicMix): MusicMix {
	if (mix.voices.every((v) => v.perMs === 0 && v.id === mix.current)) return mix;
	return left(
		mix,
		mix.voices.filter((v) => v.id === mix.current).map((v) => ({ ...v, level: 1, perMs: 0 }))
	);
}
