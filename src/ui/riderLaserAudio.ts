// The rider's gun shot on Earth (#3708, verdict A on #3369): David's own
// `rider_laser` recording played on the engine's unmuffled bus (`bus.out`), so
// Sound mute, hidden-tab suspend, MIA hush and world cover all apply while
// shooting inside a house is never muffled. Plays for all three Earth guns:
// the hand blaster on foot, the Cyclone's saddle gun and the Cyclone armour gun.
//
// Because the recording is ~2 s long and Cyclone armour fires at 10 Hz, each
// new shot smoothly fades earlier voices' tails (`tailFadeTauS`) and caps
// simultaneous voices at `maxVoices`, stealing the oldest with a click-free
// fade (`stealFadeS`). A single shot or the last shot of a burst rings out whole.
import laserOgg from '../../assets/audio/sfx/rider_laser.ogg?url';
import laserAac from '../../assets/audio/sfx/rider_laser.m4a?url';
import {
	RIDER_LASER_CLIP,
	RIDER_LASER_SOUND,
	riderLaserGain,
	voicesToSteal
} from '../core/audio/riderLaser';
import type { EngineAudio } from './engineAudio';

/** Built URLs of David's rider laser clip: OGG and its AAC twin for Safari. */
export const RIDER_LASER_URLS = {
	[RIDER_LASER_CLIP.name]: { ogg: laserOgg, aac: laserAac }
} as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = RIDER_LASER_URLS;

export interface RiderLaserAudio {
	/** Fetches and decodes the clip once the bus exists, ahead of the first shot on Earth. */
	warm(): void;
	/**
	 * Plays one shot of David's recording. Returns true when handled (played, or
	 * silent because audio is unavailable/suspended), or false before decode so
	 * the caller can fall back to the stand-in chirp.
	 */
	fire(): boolean;
	/** Fades out any ringing shots (on run restart or Earth's ending). */
	stop(): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly tail: GainNode;
	ducked: boolean;
	stopping: boolean;
}

export function createRiderLaserAudio(engine: Pick<EngineAudio, 'bus'>): RiderLaserAudio {
	let made: AudioContext | null = null;
	let buffer: AudioBuffer | null = null;
	/** Voices still competing for the polyphony cap, oldest first. */
	const active: Voice[] = [];
	/** Every live voice (including ones finishing a steal fade) for clean stop/reset. */
	const live = new Set<Voice>();

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffer = null;
		active.length = 0;
		live.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		const urls = RIDER_LASER_URLS[RIDER_LASER_CLIP.name];
		void get(vorbis ? urls.ogg : urls.aac)
			.catch(() => get(vorbis ? urls.aac : urls.ogg))
			.then((decoded) => {
				if (made === ctx) buffer = decoded;
			})
			.catch((error: unknown) => console.warn('Earth rider gun sound unavailable:', error));
	}

	function fadeStop(voice: Voice, t: number) {
		if (voice.stopping) return;
		voice.stopping = true;
		const { stealFadeS } = RIDER_LASER_SOUND;
		voice.tail.gain.setTargetAtTime(0, t, stealFadeS / 3);
		voice.source.stop(t + stealFadeS * 2);
	}

	function stopAll() {
		if (!made || !live.size) return;
		const t = made.currentTime;
		for (const voice of live) fadeStop(voice, t);
		active.length = 0;
		live.clear();
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		fire() {
			const bus = engine.bus();
			if (!bus) return true;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return true;
			if (!buffer) return false;
			const t = ctx.currentTime;
			const { fadeInS, fadeOutS, tailFadeTauS, maxVoices } = RIDER_LASER_SOUND;
			// Gently roll off earlier voices' tails so held 10 Hz fire stays crisp and even.
			for (const voice of active) {
				if (voice.ducked) continue;
				voice.ducked = true;
				voice.tail.gain.setTargetAtTime(0, t, tailFadeTauS);
			}
			// Keep simultaneous voices capped, fading the oldest out smoothly.
			const steal = voicesToSteal(active.length, maxVoices);
			for (let i = 0; i < steal; i++) {
				const oldest = active.shift();
				if (oldest) fadeStop(oldest, t);
			}
			const gain = riderLaserGain();
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			const env = ctx.createGain();
			env.gain.value = 0;
			env.gain.setValueAtTime(0, t);
			env.gain.linearRampToValueAtTime(gain, t + fadeInS);
			const end = t + buffer.duration;
			env.gain.setValueAtTime(gain, Math.max(t + fadeInS, end - fadeOutS));
			env.gain.linearRampToValueAtTime(0, end);
			const tail = ctx.createGain();
			tail.gain.value = 1;
			source.connect(env);
			env.connect(tail);
			tail.connect(out);
			const voice: Voice = { source, env, tail, ducked: false, stopping: false };
			active.push(voice);
			live.add(voice);
			source.onended = () => {
				source.disconnect();
				env.disconnect();
				tail.disconnect();
				live.delete(voice);
				const idx = active.indexOf(voice);
				if (idx >= 0) active.splice(idx, 1);
			};
			source.start(t);
			return true;
		},
		stop: stopAll
	};
}
