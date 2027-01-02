import type { Sfx } from './engineAudio';
import { loadMute, saveMute } from '../core/audio/mutePrefs';
import {
	currentVoice,
	endVoice,
	fadeMusic,
	failVoice,
	NO_MUSIC,
	requestMusic,
	settleMix,
	stepMix,
	swapMusic,
	voiceGain,
	type MusicMix
} from '../core/audio/musicMix';

/**
 * With `onLaunch`, music waits for the intro's launch press instead of trying
 * to autoplay and starting on the first click, key or tap: call the returned
 * function from inside that press, which is the user gesture browsers require.
 * A gamepad press is not a gesture, so if that play is refused, music falls
 * back to starting on the next click, key or tap, as it does without `onLaunch`.
 *
 * `sfx` (every sound effect) starts on the same gesture. The music and the
 * sound effects each have their own mute button (#274, #105 B), each kept in
 * `store`; neither touches the other.
 */
export interface Music {
	/** Start the music; call it from inside a user gesture (see above). */
	play(): void;
	/**
	 * A restart or replay (#181): the music starts over from the top, as on a
	 * launch. It only rewinds: mute stays as the player left it, the engine
	 * (and its hidden-tab suspend) is untouched, and music still waiting for a
	 * gesture still waits, so it starts from the top when it gets one.
	 */
	restart(): void;
	/**
	 * Once a frame, and only once (each call eases it a step, so two that differ
	 * undo each other, #3713): the volume (0-1) the music dips to under a song in
	 * the world, Minmei's cassette from the stereo (#569), and under one that is
	 * music itself, the hallucination's (#3713). The lower of the two wins.
	 * `world` is ignored while the Sound mute silences that song; `song` has the
	 * Music mute, as this does.
	 */
	duck(world: number, song?: number): void;
	/**
	 * Cuts the soundtrack for a silent screen (Earth's credits roll, #3411, #3791):
	 * pauses playback, zeroes volume, and holds it silent across per-frame `duck()`
	 * calls and gesture unlocks until `play()` or `restart()` starts music again.
	 */
	silence(): void;
	/**
	 * A game event asks for `url` (null: the game's own track, none today), by
	 * the rules of core/audio/musicMix (#4101): it may crossfade, fade to silence
	 * or be dropped. True when `url` is what plays after it.
	 */
	request(url: string | null, options?: TrackOptions): boolean;
	/**
	 * The player's own files changed (#3581, #3719), or a run began: `url` plays
	 * at once if the run has started, unless it was the one asked for already.
	 */
	setOverride(url: string | null, options?: TrackOptions): void;
	/**
	 * Whether the player is MIA (#4287): true fades out all that plays and starts
	 * nothing new; false, or a restart, lets the next event start music again.
	 */
	mia(down: boolean): void;
	/** Once a frame, paused or not: moves the fades and the quiet interval on (#4101). */
	frame(dtMs: number): void;
	/** Whether a track is playing that is not on its way out (#4520). */
	playing(): boolean;
	/** Whether the player has muted music (#3713). */
	isMuted(): boolean;
	/** Whether the player has muted every other sound (#4164): a voice nobody hears hushes nothing. */
	soundMuted(): boolean;
}

export interface TrackOptions {
	/** It plays as battle music (#4101). */
	readonly battle?: boolean;
	/** Called when the file cannot be decoded or played. */
	readonly onBroken?: () => void;
	/** Called when it finishes playing naturally. Nothing follows it by itself. */
	readonly onEnded?: () => void;
}

/** One recording, in both codecs: OGG Vorbis where it plays, else AAC. */
export interface Track {
	readonly ogg: string;
	readonly aac: string;
}

/**
 * The soundtrack: none for now (#2161). Battle Stations was removed from the
 * source tree and the build (CutList.md); the slot stays, silent, for
 * David's replacement. Put it here as `{ ogg, aac }` from `?url` imports of
 * `assets/audio/music/`. With none, the Music button only keeps its mute.
 */
const SOUNDTRACK: Track | null = null;

/**
 * Takes an element's file away. `src = ''` would not: it resolves to the page's
 * own address, which the browser then fetches as audio and fails on (#3581).
 */
export function clearSource(el: {
	src: string;
	removeAttribute?(name: string): void;
	load?(): void;
}) {
	if (typeof el.removeAttribute !== 'function') {
		el.src = '';
		return;
	}
	el.removeAttribute('src');
	el.load?.();
}

/** Whether an element's volume cannot be set (iOS), so that only a gain can fade it. */
export function volumeFixed(el: { volume: number }): boolean {
	const was = el.volume;
	el.volume = 0.5;
	const fixed = el.volume !== 0.5;
	el.volume = was;
	return fixed;
}

/** Puts an element through a gain of its own; null while there is no running context. */
export function throughGain(el: HTMLMediaElement, ctx: AudioContext | null): GainNode | null {
	if (ctx?.state !== 'running') return null;
	const gain = ctx.createGain();
	ctx.createMediaElementSource(el).connect(gain);
	gain.connect(ctx.destination);
	return gain;
}

/** Most the music's volume moves per `duck` call: about 0.3 s end to end at 60 fps. */
const DUCK_STEP = 0.05;

type Store = Parameters<typeof loadMute>[0];

/** One <audio> element and the voice of the mix it plays, if any. */
interface Deck {
	readonly el: HTMLAudioElement;
	id: number | null;
	/** The browser refused its play() for want of a gesture. */
	blocked: boolean;
	/** iOS fixes an element's volume, so there a gain does the fading. */
	readonly fixed: boolean;
	gain: GainNode | null;
}

export function startMusic(
	button: HTMLButtonElement,
	soundButton: HTMLButtonElement,
	{
		onLaunch = false,
		sfx,
		store,
		track = SOUNDTRACK,
		context = () => null
	}: {
		onLaunch?: boolean;
		sfx: Sfx;
		store?: Store;
		track?: Track | null;
		/** The page's AudioContext once it has one, for the fades on iOS. */
		context?: () => AudioContext | null;
	}
): Music {
	const mutes = loadMute(store);
	const decks: Deck[] = [];
	const first = addDeck();
	sfx.setMuted(mutes.sound);
	const soundLabel = () => (mutes.sound ? 'Unmute sound' : 'Mute sound');
	const musicLabel = () => (mutes.music ? 'Unmute music' : 'Mute music');
	soundButton.textContent = soundLabel();
	button.textContent = musicLabel();
	const defaultSrc = track
		? first.el.canPlayType('audio/ogg; codecs="vorbis"')
			? track.ogg
			: track.aac
		: null;
	let mix: MusicMix = NO_MUSIC;
	/** What was last asked for, played or not. */
	let wanted: string | null = defaultSrc;
	let options: TrackOptions = {};
	let duckLevel = 1;
	let launched = !onLaunch;
	/** The first launch, or the first after `silence()`, starts what is wanted. */
	let started = false;
	let unlock = new AbortController();
	const GESTURES = ['click', 'keydown', 'pointerup', 'touchend'];
	// The sound effects keep their own listener (#2052): muted music may
	// autoplay with no gesture, so "the music played" does not mean the
	// AudioContext is running. One real click, key or tap resumes it.
	const sfxUnlock = new AbortController();
	let sfxArmed = false;
	function armSfx() {
		if (sfxArmed) return;
		sfxArmed = true;
		const resumeSfx = () => {
			sfx.resume();
			sfxUnlock.abort();
		};
		for (const type of GESTURES) {
			window.addEventListener(type, resumeSfx, { signal: sfxUnlock.signal });
		}
	}
	let resuming = false;
	let musicBroken = false;
	let silenced = false;
	/** The player is MIA (#4287): what plays fades out, and nothing starts. */
	let down = false;
	function resetUnlock() {
		unlock.abort();
		unlock = new AbortController();
		resuming = false;
	}
	function resumeOnInput() {
		if (resuming) return;
		resuming = true;
		// A tap too (#244): the flight canvas cancels a touch's pointerdown and
		// touchstart, so a phone with no launch press (`?intro=0`, `?biome=city`)
		// sends no click. Its lift still arrives, and is a gesture.
		for (const type of GESTURES) {
			window.addEventListener(type, resume, { signal: unlock.signal });
		}
	}

	function addDeck(): Deck {
		const el = new Audio();
		el.muted = mutes.music;
		el.loop = false;
		el.volume = 1;
		const fixed = volumeFixed(el);
		const deck: Deck = { el, id: null, blocked: false, fixed, gain: null };
		if (typeof el.addEventListener === 'function') {
			el.addEventListener('error', () => fail(deck));
			el.addEventListener('ended', () => {
				if (deck.id === null) return;
				const wasCurrent = deck.id === mix.current;
				mix = endVoice(mix, deck.id);
				sync();
				if (wasCurrent) options.onEnded?.();
			});
		}
		decks.push(deck);
		return deck;
	}

	function stopDeck(deck: Deck) {
		deck.id = null;
		deck.blocked = false;
		if (typeof deck.el.pause === 'function') deck.el.pause();
		else (deck.el as { paused: boolean }).paused = true;
		clearSource(deck.el);
		deck.el.currentTime = 0;
		deck.el.volume = 0;
	}

	/** Puts `deck` through a gain where its volume is fixed; false while it cannot. */
	function canFade(deck: Deck): boolean {
		if (!deck.fixed || deck.gain) return true;
		deck.gain = throughGain(deck.el, context());
		return deck.gain !== null;
	}

	/** Makes the elements match the mix. */
	function sync() {
		// Two songs at full volume are worse than a cut.
		if (mix.voices.length > 0 && !decks.every(canFade)) mix = settleMix(mix);
		for (const deck of decks) {
			if (deck.id !== null && !mix.voices.some((v) => v.id === deck.id)) stopDeck(deck);
		}
		for (const voice of mix.voices) {
			let deck = decks.find((d) => d.id === voice.id);
			const fresh = !deck;
			deck ??= decks.find((d) => d.id === null) ?? addDeck();
			const volume = voiceGain(voice) * duckLevel;
			if (deck.gain) deck.gain.gain.value = volume;
			else if (deck.el.volume !== volume) deck.el.volume = volume;
			if (!fresh) continue;
			deck.id = voice.id;
			deck.el.src = voice.url;
			deck.el.currentTime = 0;
			playDeck(deck);
		}
		refresh();
	}

	/** The button says "Play music" for as long as a track waits for a gesture. */
	function refresh() {
		if (musicBroken) return;
		const blocked = decks.some((d) => d.blocked);
		const label = blocked ? 'Play music' : musicLabel();
		if (button.textContent !== label) button.textContent = label;
	}

	function playDeck(deck: Deck) {
		const id = deck.id;
		void deck.el.play().then(
			() => {
				if (deck.id !== id) return;
				deck.blocked = false;
				if (!decks.some((d) => d.blocked)) resetUnlock();
				refresh();
			},
			(error: unknown) => {
				if (deck.id !== id) return;
				if (error instanceof DOMException && error.name === 'NotAllowedError') {
					deck.blocked = true;
					refresh();
					resumeOnInput();
				} else if (error instanceof DOMException && error.name === 'AbortError') {
					// A pause cut the play short: the file is fine, and the next play starts it.
					return;
				} else {
					fail(deck);
				}
			}
		);
	}

	/** A file that will not play: the player's own gives way to the game's track. */
	function fail(deck: Deck) {
		const voice = mix.voices.find((v) => v.id === deck.id);
		if (!voice) return;
		const wasCurrent = voice.id === mix.current;
		mix = failVoice(mix, voice.id);
		if (voice.url === defaultSrc) {
			sync();
			resetUnlock();
			// The music is gone; the sound effects still play on their own button.
			musicBroken = true;
			button.textContent = 'Music unavailable';
			button.disabled = true;
			return;
		}
		if (wasCurrent) {
			wanted = defaultSrc;
			if (wanted !== null) mix = swapMusic(mix, { url: wanted, battle: voice.battle });
		}
		sync();
		if (wasCurrent) options.onBroken?.();
	}

	/** Plays what is wanted now, whatever was playing. */
	function start() {
		started = true;
		mix = swapMusic(mix, { url: wanted, battle: options.battle ?? false });
		sync();
	}

	function play() {
		launched = true;
		silenced = false;
		sfx.resume();
		armSfx();
		// Safari lets an element play later only if a gesture has touched it: the
		// crossfade's second one is made and loaded in this one.
		if (decks.length < 2) addDeck();
		for (const deck of decks) if (deck.id === null) deck.el.load?.();
		if (!started) start();
		else for (const deck of decks) if (deck.blocked) playDeck(deck);
	}
	function resume(event: Event) {
		if (event.target !== button) play();
	}
	if (!onLaunch && wanted !== null) resumeOnInput();
	button.addEventListener('click', () => {
		if (musicBroken) return;
		const waiting = !launched || decks.some((d) => d.blocked);
		if (wanted !== null && !silenced && waiting) {
			play();
			return;
		}
		mutes.music = !mutes.music;
		for (const { el } of decks) el.muted = mutes.music;
		refresh();
		saveMute(store, mutes);
	});
	soundButton.addEventListener('click', () => {
		mutes.sound = !mutes.sound;
		sfx.setMuted(mutes.sound);
		soundButton.textContent = soundLabel();
		saveMute(store, mutes);
	});
	// A hidden tab draws no frames, so a crossfade would hang there half done.
	if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
		document.addEventListener('visibilitychange', () => {
			if (!document.hidden) return;
			mix = settleMix(mix);
			sync();
		});
	}
	if (!onLaunch) play();
	function restart() {
		down = false;
		if (musicBroken || !launched) return;
		silenced = false;
		const current = currentVoice(mix);
		const deck = decks.find((d) => d.id !== null && d.id === current?.id);
		if (!deck || !current || current.url !== wanted) {
			start();
			return;
		}
		mix = { ...settleMix(mix), quietMs: 0 };
		deck.el.currentTime = 0;
		sync();
	}
	function duck(world: number, song = 1) {
		if (silenced) return;
		const asked = Math.min(1, Math.max(0, Math.min(mutes.sound ? 1 : world, song)));
		// A song fading beside it must not let it swell on its own way out (#4287).
		const target = down ? Math.min(duckLevel, asked) : asked;
		if (duckLevel === target) return;
		duckLevel =
			Math.abs(target - duckLevel) <= DUCK_STEP
				? target
				: duckLevel + Math.sign(target - duckLevel) * DUCK_STEP;
		sync();
	}
	function silence() {
		silenced = true;
		started = false;
		duckLevel = 1;
		mix = swapMusic(mix, { url: null, battle: false });
		sync();
		resetUnlock();
	}
	function mia(on: boolean) {
		if (on === down) return;
		down = on;
		if (!on) return;
		mix = fadeMusic(mix);
		sync();
	}
	const live = () => launched && !silenced;
	function ask(url: string | null, next: TrackOptions) {
		wanted = url ?? defaultSrc;
		options = next;
		if (musicBroken && wanted !== defaultSrc) {
			musicBroken = false;
			button.disabled = false;
			refresh();
		}
	}
	function request(url: string | null, next: TrackOptions = {}): boolean {
		ask(url, next);
		if (!live() || musicBroken) return true;
		if (down) return false;
		mix = requestMusic(mix, { url: wanted, battle: next.battle ?? false });
		sync();
		return wanted !== null && currentVoice(mix)?.url === wanted;
	}
	function setOverride(url: string | null, next: TrackOptions = {}) {
		const same = (url ?? defaultSrc) === wanted;
		ask(url, next);
		if (!same && live() && !musicBroken && !down) start();
	}
	function frame(dtMs: number) {
		if (!live()) return;
		const next = stepMix(mix, dtMs);
		if (next === mix) return;
		mix = next;
		sync();
	}
	return {
		play,
		restart,
		duck,
		silence,
		request,
		setOverride,
		mia,
		frame,
		playing: () => live() && currentVoice(mix) !== null,
		isMuted: () => mutes.music,
		soundMuted: () => mutes.sound
	};
}
