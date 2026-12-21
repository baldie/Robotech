// Minmei's cassette, heard (#450): a recording from the stereo while it plays, once in full (#1969: core ends the song
// on the sim clock, and it never loops), on the engine's bus (so the
// Sound mute and the hidden-tab suspend cover it), its level and pan following
// the camera every frame; it cuts out the moment the stereo is destroyed.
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
//
// No recording ships now (#2161): `minmei_song_1` was removed from the source
// tree and the build (CutList.md). The slot stays, silent, for David's
// replacement: put it in CASSETTE_SONG. Core still plays the tape on the sim
// clock, so the boombox, its sounds and the foes' reactions keep their timing.
import { songVoice } from '../core/audio/cassetteSong';
import { SONG_VERB, songImpulse } from '../core/audio/songVerb';
import type { Ear } from '../core/audio/intruder';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';
import type { Track } from './music';

/** The cassette's song, `{ ogg, aac }` from `?url` imports: none for now (#2161). */
const CASSETTE_SONG: Track | null = null;

/** Seconds the level and pan follow the camera over (and the song fades in over). */
const FOLLOW_S = 0.05;
/** Seconds the song takes to cut out when the stereo goes: a snap, not a click. */
const CUT_S = 0.03;

export interface CassetteAudio {
	/**
	 * Every frame: where the stereo is, whether it plays now, and the camera.
	 * Returns the song's level as heard (0 when silent), for the soundtrack's duck.
	 */
	frame(stereo: Vec3, playing: boolean, ear: Ear | null): number;
	/** A restart (#181), or a new disc put in (#1969): the next play starts the song from the top. */
	rewind(): void;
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
	/** The recording; CASSETTE_SONG if absent. With none, the stereo is silent here. */
	readonly song?: Track | null;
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
		song = CASSETTE_SONG
	}: CassetteAudioDeps = {}
): CassetteAudio {
	// No recording: nothing fetched, nothing heard, nothing ducked.
	if (!song) return { frame: () => 0, rewind() {} };
	const { ogg, aac } = song;
	function fetchSong(): SongElement {
		const el = element();
		el.loop = false;
		el.preload = 'auto';
		el.src = el.canPlayType('audio/ogg; codecs="vorbis"') ? ogg : aac;
		return el;
	}
	// Made now, when the tape is picked up, so the file is on its way before the stereo.
	let el = fetchSong();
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

	function connect(ctx: AudioContext, out: AudioNode) {
		// An element feeds one context for good: a new context needs a new element.
		if (route) {
			el.pause();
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
		if (asking || broken) return;
		asking = true;
		const mine = el;
		mine.play().then(
			() => {
				asking = false;
				if (!wanted || mine !== el) mine.pause();
			},
			(error: unknown) => {
				if (error instanceof DOMException && error.name === 'NotAllowedError') {
					onGesture(() => {
						asking = false;
						if (wanted && mine === el) start();
					});
					return;
				}
				asking = false;
				broken = true;
				console.error("Minmei's cassette could not play", error);
			}
		);
	}

	function stop() {
		wanted = false;
		if (!route || el.paused || pausing) return;
		const t = route.ctx.currentTime;
		const g = route.gain.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + CUT_S);
		const mine = el;
		pausing = setTimeout(
			() => {
				pausing = null;
				if (!wanted) mine.pause();
			},
			(CUT_S + 0.02) * 1000
		);
	}

	return {
		frame(stereo, playing, ear) {
			const bus = engine.bus();
			if (!playing || !bus || bus.ctx.state !== 'running') {
				stop();
				return 0;
			}
			if (route?.ctx !== bus.ctx) connect(bus.ctx, bus.out);
			const r = route!;
			wanted = true;
			if (pausing) {
				clearTimeout(pausing);
				pausing = null;
			}
			const heard = songVoice(stereo, ear);
			const t = r.ctx.currentTime;
			r.gain.gain.setTargetAtTime(heard.gain, t, FOLLOW_S);
			r.pan?.pan.setTargetAtTime(heard.pan, t, FOLLOW_S);
			if (el.paused && !el.ended) start();
			return broken ? 0 : heard.gain;
		},
		rewind() {
			stop();
			el.currentTime = 0;
		}
	};
}
