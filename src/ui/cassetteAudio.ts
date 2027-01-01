// Minmei's cassette, heard (#450): David's recording (#569, his verdict on
// #524; out in #2161, back on his word in #3472) from the stereo while it
// plays, once in full (#1969: core ends the song on the sim clock, and it
// never loops), on the engine's bus (so the Sound mute and the hidden-tab
// suspend cover it), its level and pan following the camera every frame; it
// cuts out the moment the stereo is destroyed.
//
// The song is six and a half minutes, so it streams through an <audio>
// element into the graph rather than decoding to a buffer (that would be some
// 70 MB of samples on a phone). This module is imported only once the tape is
// picked up, and its file is fetched only then: never at boot.
//
// The ghost town's reverb (#748) is on the song's own branch only: after its
// level, a ConvolverNode on a generated impulse (core/audio/songVerb) and its
// wet gain join the dry, panned song at the bus. Every other sound stays dry.
// `?songverb=off` leaves it out.
import ogg from '../../assets/audio/music/minmei_song_1.ogg?url';
import aac from '../../assets/audio/music/minmei_song_1.m4a?url';
import { songVoice } from '../core/audio/cassetteSong';
import { fadeGain, MUSIC_MIX } from '../core/audio/musicMix';
import { SONG_VERB, songImpulse } from '../core/audio/songVerb';
import type { Ear } from '../core/audio/intruder';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';
import { clearSource, type Track } from './music';

/** The cassette's song, `minmei_song_1` (#569, #3472). */
const CASSETTE_SONG: Track = { ogg, aac };

/** Seconds the level and pan follow the camera over (and the song fades in over). */
const FOLLOW_S = 0.05;
/** Seconds the song takes to cut out when the stereo goes: a snap, not a click. */
const CUT_S = 0.03;
/** Seconds a longer custom file fades out over when core ends the song on the sim clock (#3581). */
const FADE_OUT_S = 0.5;

export interface CassetteAudio {
	/**
	 * Every frame: where the stereo is, whether it plays now, and the camera.
	 * Returns the song's level as heard (0 when silent), for the soundtrack's duck.
	 * `fadeOut`: true when core ended the song on time (stereo still stands), so a
	 * longer custom file fades out smoothly instead of snapping off (#3581).
	 * `mia`: the player is MIA, so the song fades out as the soundtrack does
	 * (#4287) and runs on unheard: in a shared world it is still everyone's.
	 */
	frame(stereo: Vec3, playing: boolean, ear: Ear | null, fadeOut?: boolean, mia?: boolean): number;
	/** A restart (#181), or a new disc put in (#1969): the next play starts the song from the top. */
	rewind(): void;
	/**
	 * Overrides the disc's song with a local player file (object URL), or reverts
	 * to the game's track when `url` is null (#3581). Shorter custom files repeat
	 * until core ends the song; unplayable custom files fall back to the game's track.
	 */
	setOverride(url: string | null, onBroken?: () => void): void;
}

/** What this needs of an <audio> element: a fake in the tests. */
export interface SongElement {
	src: string;
	loop: boolean;
	preload: string;
	currentTime: number;
	readonly paused: boolean;
	/** Played to its end (#1969): never started again till a rewind. */
	readonly ended?: boolean;
	canPlayType(type: string): string;
	play(): Promise<void>;
	pause(): void;
	addEventListener?(type: string, listener: () => void): void;
	removeAttribute?(name: string): void;
	load?(): void;
}

export interface CassetteAudioDeps {
	/** A new element; `new Audio()` in the page. */
	readonly element?: () => SongElement;
	/**
	 * Calls `retry` on the player's next click, key or tap, once: a play the
	 * browser refused for want of a gesture is tried again inside one.
	 */
	readonly onGesture?: (retry: () => void) => void;
	/** The ghost-town reverb on the song (#748); false with `?songverb=off`. On if absent. */
	readonly verb?: boolean;
	/** The recording; CASSETTE_SONG if absent. With null, the stereo is silent here. */
	readonly song?: Track | null;
	/** Optional player-supplied file override (#3581). */
	readonly override?: { readonly url: string; readonly onBroken?: () => void } | null;
}

function nextGesture(retry: () => void) {
	const done = new AbortController();
	const once = () => {
		done.abort();
		retry();
	};
	for (const type of ['click', 'keydown', 'pointerup', 'touchend'])
		window.addEventListener(type, once, { signal: done.signal });
}

export function createCassetteAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{
		element = () => new Audio(),
		onGesture = nextGesture,
		verb = true,
		song = CASSETTE_SONG,
		override = null
	}: CassetteAudioDeps = {}
): CassetteAudio {
	let overrideUrl: string | null = override?.url ?? null;
	let onOverrideBroken: (() => void) | null = override?.onBroken ?? null;

	const defaultSrc = (target: SongElement) =>
		song ? (target.canPlayType('audio/ogg; codecs="vorbis"') ? song.ogg : song.aac) : '';

	function configure(target: SongElement) {
		target.preload = 'auto';
		if (overrideUrl !== null) {
			// A shorter custom file repeats until core ends the song on the sim clock (#3581).
			target.loop = true;
			target.src = overrideUrl;
		} else if (song) {
			target.loop = false;
			target.src = defaultSrc(target);
		} else {
			target.loop = false;
			clearSource(target);
		}
	}

	function fetchSong(): SongElement {
		const target = element();
		configure(target);
		target.addEventListener?.('error', () => {
			if (target === el && overrideUrl !== null) fallbackFromOverride();
		});
		return target;
	}

	// Made now, when the tape is picked up, so the file is on its way before the stereo.
	// With an empty slot and no override (#2161), fetch nothing.
	let el: SongElement | null = song || overrideUrl ? fetchSong() : null;
	let route: {
		ctx: AudioContext;
		gain: GainNode;
		pan: StereoPannerNode | null;
	} | null = null;
	/** The song should be playing (the stereo plays and the context runs). */
	let wanted = false;
	/** A play() is in flight, or waits for a gesture: do not ask again. */
	let asking = false;
	let broken = false;
	let pausing: ReturnType<typeof setTimeout> | null = null;
	/** When the MIA fade began (context seconds); -Infinity if no song was playing then, null while not MIA. */
	let miaFrom: number | null = null;

	function fallbackFromOverride() {
		if (overrideUrl === null) return;
		const report = onOverrideBroken;
		overrideUrl = null;
		onOverrideBroken = null;
		asking = false;
		if (el) {
			el.pause();
			if (song) {
				el.loop = false;
				el.src = defaultSrc(el);
				el.currentTime = 0;
				if (wanted) start();
			} else {
				el.loop = false;
				clearSource(el);
			}
		}
		report?.();
	}

	function connect(ctx: AudioContext, out: AudioNode) {
		// An element feeds one context for good: a new context needs a new element.
		if (route) {
			el?.pause();
			el = fetchSong();
		} else if (!el) {
			el = fetchSong();
		}
		const source = ctx.createMediaElementSource(el as HTMLMediaElement);
		const gain = ctx.createGain();
		gain.gain.value = 0;
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		source.connect(gain);
		// The dry song, panned to the stereo's side...
		const dry = ctx.createGain();
		dry.gain.value = verb ? SONG_VERB.dry : 1;
		if (pan) {
			gain.connect(pan);
			pan.connect(dry);
		} else gain.connect(dry);
		dry.connect(out);
		// ...and the street's echo of it all round (#748), its own branch only.
		if (verb) {
			const [left, right] = songImpulse(ctx.sampleRate);
			const impulse = ctx.createBuffer(2, left.length, ctx.sampleRate);
			impulse.copyToChannel(left, 0);
			impulse.copyToChannel(right, 1);
			const convolver = ctx.createConvolver();
			convolver.buffer = impulse;
			const wet = ctx.createGain();
			wet.gain.value = SONG_VERB.wet;
			gain.connect(convolver);
			convolver.connect(wet);
			wet.connect(out);
		}
		route = { ctx, gain, pan };
	}

	function start() {
		if (asking || broken || !el || (!song && !overrideUrl)) return;
		asking = true;
		const mine = el;
		const attempted = overrideUrl;
		mine.play().then(
			() => {
				asking = false;
				if (!wanted || mine !== el || attempted !== overrideUrl) mine.pause();
			},
			(error: unknown) => {
				if (mine !== el || attempted !== overrideUrl) {
					asking = false;
					return;
				}
				if (error instanceof DOMException && error.name === 'NotAllowedError') {
					onGesture(() => {
						asking = false;
						if (wanted && mine === el && attempted === overrideUrl) start();
					});
					return;
				}
				asking = false;
				// A pause cut the play short (the menu opened, the song rewound): the file is fine,
				// and the next frame that wants it asks again.
				if (error instanceof DOMException && error.name === 'AbortError') return;
				if (overrideUrl !== null) {
					fallbackFromOverride();
					return;
				}
				broken = true;
				console.error("Minmei's cassette could not play", error);
			}
		);
	}

	function stop(fadeOut = false) {
		wanted = false;
		if (!route || !el || el.paused || pausing) return;
		const dur = fadeOut ? FADE_OUT_S : CUT_S;
		const t = route.ctx.currentTime;
		const g = route.gain.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + dur);
		const mine = el;
		pausing = setTimeout(
			() => {
				pausing = null;
				if (!wanted) mine.pause();
			},
			(dur + 0.02) * 1000
		);
	}

	return {
		frame(stereo, playing, ear, fadeOut = false, mia = false) {
			if (!mia) miaFrom = null;
			else if (!playing || !wanted) miaFrom = -Infinity;
			if (!song && !overrideUrl) {
				stop(fadeOut);
				return 0;
			}
			const bus = engine.bus();
			if (!playing || !bus || bus.ctx.state !== 'running') {
				stop(fadeOut);
				return 0;
			}
			if (route?.ctx !== bus.ctx) connect(bus.ctx, bus.song ?? bus.out);
			const r = route!;
			wanted = true;
			if (pausing) {
				clearTimeout(pausing);
				pausing = null;
			}
			const heard = songVoice(stereo, ear);
			const t = r.ctx.currentTime;
			if (mia) miaFrom ??= t;
			const left =
				miaFrom === null ? 1 : Math.max(0, 1 - ((t - miaFrom) * 1000) / MUSIC_MIX.fadeMs);
			const gain = heard.gain * fadeGain(left);
			r.gain.gain.setTargetAtTime(gain, t, FOLLOW_S);
			r.pan?.pan.setTargetAtTime(heard.pan, t, FOLLOW_S);
			if (el && el.paused && (overrideUrl !== null || !el.ended)) start();
			return broken ? 0 : gain;
		},
		rewind() {
			stop();
			// Another disc while MIA is not the one that was fading.
			if (miaFrom !== null) miaFrom = -Infinity;
			if (el) el.currentTime = 0;
		},
		setOverride(url, onBroken) {
			if (url === overrideUrl) {
				onOverrideBroken = onBroken ?? null;
				return;
			}
			overrideUrl = url;
			onOverrideBroken = onBroken ?? null;
			broken = false;
			asking = false;
			if (!el) {
				if (overrideUrl || song) el = fetchSong();
				return;
			}
			el.pause();
			configure(el);
			el.currentTime = 0;
			if (wanted && (overrideUrl || song)) start();
		}
	};
}
