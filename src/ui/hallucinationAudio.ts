/**
 * Flowers of Life hallucination music player (#3713): plays the player's local
 * swap-in track for `earth_music_invid_hallucination` once while trapped in the
 * hallucination spell, fades it smoothly on escape into recovery, fades it as
 * the soundtrack does when the player goes MIA (#4287), and stops cleanly on
 * pause, victory, End run, or restart.
 *
 * No audio file ships in the repo for this slot: when no swap-in URL is set,
 * nothing is fetched or played, while the core 172 s sim clock still drives
 * visuals, pull and lethality identically (muted or not).
 *
 * Uses one single `<audio>` element per session so overlapping patches can
 * never spawn duplicate tracks.
 *
 * The same song takes over from battle's music for whoever stays about the Invid
 * hive (#4520, core/audio/hiveMusic), by the soundtrack's own crossfade. It is this
 * one element for both, so a flower's spell there neither starts it over nor plays
 * it twice: the song goes on from where it was, and the spell, whose clock is the
 * core's, kills when it would have. Only if the song runs out first does the spell
 * bring it back, at the spell's own place in it.
 */
import type { HallucinationState } from '../core/earth/hallucination';
import { musicDuck } from '../core/audio/cassetteSong';
import { fadeGain, MUSIC_MIX } from '../core/audio/musicMix';
import { clearSource, throughGain, volumeFixed } from './music';

/** Fade-in time when the spell takes hold (s). */
const FADE_IN_S = 0.6;
/** Smooth fade-out time when the player escapes before the final beat (s). */
const FADE_OUT_S = 2.0;
/** All the way down under a voice, or back up (#4164), as the soundtrack's own dip. */
const DUCK_S = 0.3;
/** Quick stop fade on the run's end (s). */
const CUT_OUT_S = 0.35;
/** To and from battle's music at the hive (s, #4520): the soundtrack's own crossfade. */
const HIVE_FADE_S = MUSIC_MIX.fadeMs / 1000;
/** Maximum allowed drift (s) before syncing playback position to the core spell clock. */
const SYNC_TOLERANCE_S = 0.75;

/** Minimal `<audio>` element shape for unit tests without a browser DOM. */
export interface HallucinationAudioElement {
	src: string;
	loop: boolean;
	preload: string;
	currentTime: number;
	volume: number;
	muted: boolean;
	readonly paused: boolean;
	readonly ended?: boolean;
	play(): Promise<void>;
	pause(): void;
	addEventListener?(type: string, listener: () => void): void;
	removeAttribute?(name: string): void;
	load?(): void;
}

export interface HallucinationAudioDeps {
	readonly element?: () => HallucinationAudioElement;
	readonly onGesture?: (retry: () => void) => void;
	/** The page's AudioContext once it has one, for the MIA fade on iOS. */
	readonly context?: () => AudioContext | null;
}

export interface HallucinationAudioFrame {
	readonly state: HallucinationState | undefined;
	/** Frame time in milliseconds, as the sim gets it (`screenFrame().simMs`); for smooth volume fading only, never sim timing. */
	readonly frameMs: number;
	/** True when paused, hidden, or menus freeze the run. */
	readonly paused: boolean;
	/** True when Victory stamp down, or End run. */
	readonly ended: boolean;
	/** True while the player is MIA (#4287), whatever `ended` says. */
	readonly mia?: boolean;
	/** True when the player has muted Music. */
	readonly muted: boolean;
	/** How loud it may be under a voice (0 to 1, #4164). Absent: as loud as ever. */
	readonly duck?: number;
	/** The hive's part (#4520). Absent: there is none. */
	readonly hive?: {
		/** Battle is on. */
		readonly battle: boolean;
		/** ...and the player has been about the hive long enough for the song to take over. */
		readonly takesOver: boolean;
		/** Battle's music is playing: the song only ever takes over from music, never from silence (#4101). */
		readonly playing: boolean;
	};
}

const NO_HIVE = { battle: false, takesOver: false, playing: false } as const;
/** How far through its equal-power fade `gain` is (0 to 1). */
const levelOf = (gain: number): number => (Math.asin(Math.min(1, Math.max(0, gain))) * 2) / Math.PI;

export interface HallucinationAudio {
	/** Updates playback and volume each render frame. Returns audible level (0..1) for ducking. */
	frame(ctx: HallucinationAudioFrame): number;
	/** What the hive's song leaves of the soundtrack (0 to 1, #4520): its side of their crossfade. */
	leaves(): number;
	/** Sets or clears the local swap-in object URL for `earth_music_invid_hallucination`. */
	setOverride(url: string | null, onBroken?: () => void): void;
	/** Hard stop and rewind on run restart / replay. */
	reset(): void;
}

function nextGesture(retry: () => void) {
	if (typeof window === 'undefined') return;
	const done = new AbortController();
	const once = () => {
		done.abort();
		retry();
	};
	for (const type of ['click', 'keydown', 'pointerup', 'touchend'])
		window.addEventListener(type, once, { signal: done.signal });
}

export function createHallucinationAudio({
	element = () => new Audio(),
	onGesture = nextGesture,
	context = () => null
}: HallucinationAudioDeps = {}): HallucinationAudio {
	let el: HallucinationAudioElement | null = null;
	let overrideUrl: string | null = null;
	let onOverrideBroken: (() => void) | null = null;
	let wanted = false;
	let asking = false;
	let fading = false;
	let fadeRate = 1 / FADE_OUT_S;
	let volume = 0;
	/** Its level under a voice now, eased (#4164): `volume` is the song's own fade. */
	let under = 1;
	/** How fast the MIA fade goes (volume a second), from where it began; null while not MIA. */
	let miaRate: number | null = null;
	/** iOS fixes an element's volume: from its first MIA fade on, the gain does the fading. */
	let fixed = false;
	let gain: GainNode | null = null;
	/** The song goes on at the hive's word (#4520), not on the spell's clock. */
	let hives = false;
	/** It has played to its end at the hive: silence till the player leaves (#4101). */
	let rested = false;
	/** How far the soundtrack has faded out under the hive's song (0 to 1)... */
	let hushed = 0;
	/** ...and how long battle has been over (s): its music is fading out by itself, and must not come up again as it goes. */
	let peaceS = 0;

	/** `volume` a step of the crossfade on, `up` or down. */
	const crossfaded = (step: number, up: boolean) => {
		const level = levelOf(volume) + (up ? step : -step) / HIVE_FADE_S;
		return fadeGain(Math.min(1, Math.max(0, level)));
	};
	/** What the soundtrack is to make way for as it does for a spell's song. */
	const heard = (muted: boolean) => (muted || hives ? 0 : volume);

	function hush(step: number, on: boolean, battle: boolean) {
		peaceS = battle ? 0 : peaceS + step;
		if (on) hushed = Math.min(1, hushed + step / HIVE_FADE_S);
		else if (battle || peaceS > HIVE_FADE_S) hushed = Math.max(0, hushed - step / HIVE_FADE_S);
	}

	function setVolume(target: HallucinationAudioElement, value: number) {
		if (gain) gain.gain.value = value;
		else target.volume = value;
	}
	function canFade(target: HallucinationAudioElement): boolean {
		if (gain || !fixed) return true;
		gain = throughGain(target as HTMLMediaElement, context());
		return gain !== null;
	}

	function ensureElement(): HallucinationAudioElement {
		if (!el) {
			el = element();
			el.preload = 'auto';
			el.loop = false;
			fixed = volumeFixed(el);
			el.volume = 0;
			el.addEventListener?.('error', () => {
				if (overrideUrl !== null) handleBroken();
			});
		}
		return el;
	}

	function pauseEl() {
		if (!el) return;
		if (!el.paused) el.pause();
	}

	function stopImmediate() {
		wanted = false;
		fading = false;
		asking = false;
		hives = false;
		volume = 0;
		if (el) {
			setVolume(el, 0);
			pauseEl();
			el.currentTime = 0;
		}
	}

	function handleBroken() {
		if (overrideUrl === null) return;
		const report = onOverrideBroken;
		overrideUrl = null;
		onOverrideBroken = null;
		stopImmediate();
		rested = false;
		hushed = 0;
		peaceS = 0;
		if (el) clearSource(el);
		report?.();
	}

	function startPlayback() {
		if (asking || !el || !overrideUrl || el.ended) return;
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
						if (wanted && mine === el && attempted === overrideUrl) startPlayback();
					});
					return;
				}
				asking = false;
				if (error instanceof DOMException && error.name === 'AbortError') return;
				handleBroken();
			}
		);
	}

	return {
		frame({ state, frameMs, paused, ended, mia = false, muted, duck = 1, hive = NO_HIVE }) {
			if (!mia) miaRate = null;
			if (!overrideUrl) return 0;
			const step = Math.max(0, Math.min(0.25, frameMs / 1000));
			const by = step / DUCK_S;
			under = under + Math.max(-by, Math.min(by, duck - under));
			const target = ensureElement();
			target.muted = muted;

			if (paused) {
				wanted = false;
				pauseEl();
				return 0;
			}

			if (mia) {
				// Over the soundtrack's 5 s from however loud it is; one already on its way out keeps its pace.
				miaRate ??= fading ? fadeRate : (volume * 1000) / MUSIC_MIX.fadeMs;
				wanted = false;
				fading = true;
				volume = Math.max(0, volume - step * miaRate);
				if (volume <= 0 || target.paused || !canFade(target)) {
					stopImmediate();
					return 0;
				}
				setVolume(target, volume * under);
				return heard(muted);
			}

			if (ended) {
				// Never crossfade back into battle music on an ended run (#4549): wait out its own fade under Victory, and hold it down on End run.
				hush(step, false, false);
				if (volume > 0 && !target.paused) {
					wanted = false;
					fading = true;
					fadeRate = 1 / CUT_OUT_S;
					volume = Math.max(0, volume - step * fadeRate);
					setVolume(target, volume * under);
					if (volume <= 0) stopImmediate();
					return heard(muted);
				}
				stopImmediate();
				return 0;
			}

			if (hives && target.ended) {
				stopImmediate();
				rested = true;
			}
			if (!hive.takesOver) rested = false;
			const trapped = state?.phase === 'trapped';
			const sounds = volume > 0 && !target.paused;
			const on = hive.takesOver && !rested && (hives || sounds || hive.playing) && canFade(target);
			hush(step, on || rested || (hives && trapped), hive.battle);

			if (trapped ? hives : on) {
				if (!hives) {
					// A spell's song goes on as it is, and the soundtrack no louder than it was under it.
					if (sounds) hushed = Math.max(hushed, 1 - levelOf(musicDuck(muted ? 0 : volume)));
					else {
						volume = 0;
						target.currentTime = 0;
					}
					hives = true;
				}
				wanted = true;
				fading = false;
				volume = crossfaded(step, true);
				setVolume(target, volume * under);
				if (target.paused && !target.ended) startPlayback();
				return 0;
			}

			if (trapped) {
				const wasActive = wanted && !fading;
				wanted = true;
				fading = false;
				const simSec = Math.max(0, state.elapsedMs / 1000);
				if (!wasActive || Math.abs(target.currentTime - simSec) > SYNC_TOLERANCE_S) {
					target.currentTime = simSec;
				}
				volume = Math.min(1, volume + step / FADE_IN_S);
				setVolume(target, volume * under);
				if (target.paused && !target.ended) startPlayback();
				return muted ? 0 : volume;
			}

			// Left the hive behind the pause menu, which a world with others in it does not stop for.
			if (hives && !wanted && !fading && target.paused) stopImmediate();
			// Escaped into recovery (or cleared): fade out smoothly if playing.
			if (wanted || fading || (!target.paused && volume > 0)) {
				wanted = false;
				fading = true;
				fadeRate = 1 / (hives ? HIVE_FADE_S : FADE_OUT_S);
				volume = hives ? crossfaded(step, false) : Math.max(0, volume - step * fadeRate);
				setVolume(target, volume * under);
				const left = heard(muted);
				if (volume <= 0) stopImmediate();
				return left;
			}

			return 0;
		},

		leaves: () => fadeGain(1 - hushed),

		setOverride(url, onBroken) {
			if (url === overrideUrl) {
				onOverrideBroken = onBroken ?? null;
				return;
			}
			overrideUrl = url;
			onOverrideBroken = onBroken ?? null;
			asking = false;
			rested = false;
			if (!url) {
				stopImmediate();
				hushed = 0;
				peaceS = 0;
				if (el) clearSource(el);
				return;
			}
			const target = ensureElement();
			pauseEl();
			target.loop = false;
			target.src = url;
			target.currentTime = 0;
			setVolume(target, volume * under);
			if (wanted && !fading) startPlayback();
		},

		reset() {
			stopImmediate();
			rested = false;
			hushed = 0;
			peaceS = 0;
		}
	};
}
