import type { Sfx } from './engineAudio';
import { loadMute, saveMute } from '../core/audio/mutePrefs';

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
	 * Music mute, as this does. (iOS fixes an element's volume, so there it does
	 * not dip.)
	 */
	duck(world: number, song?: number): void;
	/**
	 * Cuts the soundtrack for a silent screen (Earth's credits roll, #3411, #3791):
	 * pauses playback, zeroes volume, and holds it silent across per-frame `duck()`
	 * calls and gesture unlocks until `play()` or `restart()` starts music again.
	 */
	silence(): void;
	/**
	 * Overrides the soundtrack with a local player file (object URL), or clears
	 * back to the game's track when `url` is null (#3581, #3719). Applies at once
	 * when the run has started; falls back to the game's track if the file fails.
	 */
	setOverride(url: string | null, onBrokenOrOptions?: (() => void) | TrackOverrideOptions): void;
	/** Whether the player has muted music (#3713). */
	isMuted(): boolean;
}

/** Options for `Music.setOverride` (#3719): looping vs one-shot playback and callbacks. */
export interface TrackOverrideOptions {
	/** Whether the track loops (`true` by default). `false` plays once and invokes `onEnded`. */
	readonly loop?: boolean;
	/** Optional identity key (e.g. one-shot sequence) so re-triggering the same URL plays again. */
	readonly key?: string | number;
	/** Called when the local file cannot be decoded or played. */
	readonly onBroken?: () => void;
	/** Called when a non-looping (`loop: false`) track finishes playing naturally. */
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

/** Most the music's volume moves per `duck` call: about 0.3 s end to end at 60 fps. */
const DUCK_STEP = 0.05;

type Store = Parameters<typeof loadMute>[0];

export function startMusic(
	button: HTMLButtonElement,
	soundButton: HTMLButtonElement,
	{
		onLaunch = false,
		sfx,
		store,
		track = SOUNDTRACK
	}: { onLaunch?: boolean; sfx: Sfx; store?: Store; track?: Track | null }
): Music {
	const mutes = loadMute(store);
	const music = new Audio();
	music.muted = mutes.music;
	sfx.setMuted(mutes.sound);
	const soundLabel = () => (mutes.sound ? 'Unmute sound' : 'Mute sound');
	const musicLabel = () => (mutes.music ? 'Unmute music' : 'Mute music');
	soundButton.textContent = soundLabel();
	button.textContent = musicLabel();
	const defaultSrc = track
		? music.canPlayType('audio/ogg; codecs="vorbis"')
			? track.ogg
			: track.aac
		: '';
	// No track (#2161): the element never gets a source and never plays.
	if (defaultSrc) music.src = defaultSrc;
	music.loop = true;
	let overrideUrl: string | null = null;
	let overrideLoop = true;
	let overrideKey: string | number | undefined = undefined;
	let onOverrideBroken: (() => void) | null = null;
	let onOverrideEnded: (() => void) | null = null;
	let launched = !onLaunch;
	const hasSource = () => Boolean(overrideUrl || defaultSrc);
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

	function pauseElement() {
		if (typeof music.pause === 'function') music.pause();
		else (music as { paused: boolean }).paused = true;
	}

	function fallbackFromOverride() {
		if (overrideUrl === null) return;
		const report = onOverrideBroken;
		overrideUrl = null;
		overrideLoop = true;
		overrideKey = undefined;
		onOverrideBroken = null;
		onOverrideEnded = null;
		musicBroken = false;
		button.disabled = false;
		button.textContent = musicLabel();
		resetUnlock();
		if (defaultSrc) {
			music.src = defaultSrc;
			music.loop = true;
			music.currentTime = 0;
			if (launched && !silenced) play();
		} else {
			pauseElement();
			clearSource(music);
			music.currentTime = 0;
		}
		report?.();
	}

	if (typeof music.addEventListener === 'function') {
		music.addEventListener('error', () => {
			if (overrideUrl !== null) fallbackFromOverride();
		});
		music.addEventListener('ended', () => {
			if (overrideUrl !== null && !overrideLoop) {
				const ended = onOverrideEnded;
				onOverrideEnded = null;
				ended?.();
			}
		});
	}

	function play() {
		launched = true;
		if (silenced) {
			silenced = false;
			music.volume = 1;
		}
		sfx.resume();
		armSfx();
		if (!hasSource()) return;
		const attempted = overrideUrl;
		const attemptedKey = overrideKey;
		void music.play().then(
			() => {
				if (attempted !== overrideUrl || attemptedKey !== overrideKey || silenced) return;
				resetUnlock();
				button.textContent = musicLabel();
			},
			(error: unknown) => {
				if (attempted !== overrideUrl || attemptedKey !== overrideKey || silenced) return;
				if (error instanceof DOMException && error.name === 'NotAllowedError') {
					button.textContent = 'Play music';
					resumeOnInput();
				} else if (error instanceof DOMException && error.name === 'AbortError') {
					// A pause cut the play short: the file is fine, and the next play starts it.
					return;
				} else if (overrideUrl !== null) {
					fallbackFromOverride();
				} else {
					resetUnlock();
					// The music is gone; the sound effects still play on their own button.
					musicBroken = true;
					button.textContent = 'Music unavailable';
					button.disabled = true;
				}
			}
		);
	}
	function resume(event: Event) {
		if (event.target !== button) play();
	}
	if (!onLaunch && hasSource()) resumeOnInput();
	button.addEventListener('click', () => {
		if (musicBroken) return;
		if (hasSource() && music.paused) {
			play();
			return;
		}
		mutes.music = !mutes.music;
		music.muted = mutes.music;
		button.textContent = musicLabel();
		saveMute(store, mutes);
	});
	soundButton.addEventListener('click', () => {
		mutes.sound = !mutes.sound;
		sfx.setMuted(mutes.sound);
		soundButton.textContent = soundLabel();
		saveMute(store, mutes);
	});
	if (!onLaunch) play();
	function restart() {
		if (musicBroken) return;
		music.currentTime = 0;
		if (silenced) {
			silenced = false;
			music.volume = 1;
			if (launched && hasSource()) play();
		}
	}
	function duck(world: number, song = 1) {
		if (silenced) return;
		const target = Math.min(1, Math.max(0, Math.min(mutes.sound ? 1 : world, song)));
		const now = music.volume;
		if (now === target) return;
		music.volume =
			Math.abs(target - now) <= DUCK_STEP ? target : now + Math.sign(target - now) * DUCK_STEP;
	}
	function silence() {
		silenced = true;
		resetUnlock();
		pauseElement();
		music.volume = 0;
	}
	function setOverride(
		url: string | null,
		onBrokenOrOptions?: (() => void) | TrackOverrideOptions
	) {
		const opts: TrackOverrideOptions =
			typeof onBrokenOrOptions === 'function'
				? { onBroken: onBrokenOrOptions }
				: (onBrokenOrOptions ?? {});
		const nextLoop = opts.loop ?? true;
		const nextKey = opts.key;
		if (url === overrideUrl && nextLoop === overrideLoop && nextKey === overrideKey) {
			onOverrideBroken = opts.onBroken ?? null;
			onOverrideEnded = opts.onEnded ?? null;
			return;
		}
		overrideUrl = url;
		overrideLoop = nextLoop;
		overrideKey = nextKey;
		onOverrideBroken = opts.onBroken ?? null;
		onOverrideEnded = opts.onEnded ?? null;
		musicBroken = false;
		button.disabled = false;
		button.textContent = musicLabel();
		resetUnlock();
		const nextSrc = overrideUrl ?? defaultSrc;
		if (!nextSrc) {
			pauseElement();
			clearSource(music);
			music.currentTime = 0;
			return;
		}
		music.src = nextSrc;
		music.loop = overrideUrl !== null ? overrideLoop : true;
		music.currentTime = 0;
		if (launched && !silenced) play();
	}
	return { play, restart, duck, silence, setOverride, isMuted: () => mutes.music };
}
