import shieldOgg from '../../assets/audio/sfx/shield_hit.ogg?url';
import shieldAac from '../../assets/audio/sfx/shield_hit.m4a?url';
import { shieldHitGain } from '../core/audio/shield';
import type { EngineAudioDeps, Sfx } from './engineAudio';
import { preferPlaybackSession } from './audioSession';

/** The shield's hit sound (#190), driven by the same launch press and mute as the engine. */
export interface ShieldAudio extends Sfx {
	/** A shield hit (core/collision/shield touchShield) of `strength`, 0-1. */
	hit(strength: number): void;
	/** Cuts whatever is still sounding: a restart (#232 review). */
	stop(): void;
}

export type ShieldAudioDeps = Pick<
	EngineAudioDeps,
	'createContext' | 'load' | 'ogg' | 'doc' | 'preparePlayback'
>;

/**
 * Seconds a sounding hit takes to fall away when the next one starts: a scrape
 * retriggers every 250 ms, and the 1 s placeholder would otherwise pile up.
 */
const CUT = 0.06;

function browserDeps(): ShieldAudioDeps | null {
	if (typeof AudioContext === 'undefined') return null;
	return {
		createContext: () => new AudioContext(),
		load: async (url) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return response.arrayBuffer();
		},
		ogg: new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '',
		doc: document,
		preparePlayback: () => preferPlaybackSession(navigator)
	};
}

/** Several sounds as one, for the music's launch press and mute (src/ui/music.ts). */
export function chainSfx(...all: Sfx[]): Sfx {
	return {
		resume: () => all.forEach((sfx) => sfx.resume()),
		setMuted: (muted) => all.forEach((sfx) => sfx.setMuted(muted))
	};
}

const silent: ShieldAudio = { resume() {}, setMuted() {}, hit() {}, stop() {} };

/**
 * The shield hit's one-shot. Kept out of src/ui/engineAudio.ts, with its own
 * small context, so the two can change apart; it follows the same rules: the
 * file loads at once, the context is made on the launch press (resume), the
 * mute and a hidden tab silence it, and a refused context plays nothing.
 * `on` false (`?shield=off`) makes nothing.
 */
export function createShieldAudio(
	on: boolean,
	deps: ShieldAudioDeps | null = browserDeps()
): ShieldAudio {
	if (!on || !deps) return silent;
	const { createContext, load, ogg, doc } = deps;
	const file = load(ogg ? shieldOgg : shieldAac);
	file.catch(() => {}); // reported once the context exists
	let ctx: AudioContext | null = null;
	let master: GainNode | null = null;
	let buffer: AudioBuffer | null = null;
	let muted = false;
	let refused = false;
	/** The hit still sounding, to cut when the next one starts. */
	let last: GainNode | null = null;

	function build(c: AudioContext) {
		master = c.createGain();
		master.gain.value = muted ? 0 : 1;
		master.connect(c.destination);
		// If the codec canPlayType chose will not load or decode, try the other once.
		void file
			.then((data) => c.decodeAudioData(data))
			.catch(() => load(ogg ? shieldAac : shieldOgg).then((data) => c.decodeAudioData(data)))
			.then((decoded) => (buffer = decoded))
			.catch((error: unknown) => console.warn('Shield sound unavailable:', error));
	}

	doc.addEventListener('visibilitychange', () => {
		if (!ctx) return;
		void (doc.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
	});

	return {
		resume() {
			if (refused) return;
			if (!ctx) {
				try {
					deps.preparePlayback?.();
				} catch {
					// A courtesy; the sound plays either way.
				}
				try {
					ctx = createContext();
				} catch (error) {
					refused = true;
					console.warn('Shield sound unavailable:', error);
					return;
				}
				build(ctx);
			}
			if (ctx.state !== 'running' && !doc.hidden) void ctx.resume().catch(() => {});
		},
		setMuted(value) {
			muted = value;
			if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
		},
		stop() {
			if (ctx) last?.gain.setTargetAtTime(0, ctx.currentTime, CUT);
			last = null;
		},
		hit(strength) {
			// A hit before the sound is ready is dropped: late, it would not match the flare.
			if (!ctx || !master || !buffer) return;
			const gain = shieldHitGain(strength);
			if (gain <= 0) return;
			last?.gain.setTargetAtTime(0, ctx.currentTime, CUT);
			const voice = ctx.createGain();
			voice.gain.value = gain;
			voice.connect(master);
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.connect(voice);
			source.onended = () => {
				source.disconnect();
				voice.disconnect();
				if (last === voice) last = null;
			};
			source.start(ctx.currentTime);
			last = voice;
		}
	};
}
