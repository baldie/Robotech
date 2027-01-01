// The rider's gun shots on Earth (#3708, verdict A on #3369; upgrade levels #3469):
// David's own recordings played on the engine's unmuffled bus (`bus.out`), so
// Sound mute, hidden-tab suspend, MIA hush and world cover all apply while
// shooting inside a house is never muffled. Plays `one_blast` (#4275) for the hand
// blaster at level 0 and the saddle gun, `rider_laser` for the armour gun at level 0, and David's
// heavier upgrade recordings for hand blaster levels 1..3 and Cyclone armour
// gun levels 1..3 once bought at Lunk's truck (#3439).
//
// Because the clips ring out up to ~2.2 s and Cyclone armour fires at 10 Hz,
// each new shot smoothly fades earlier voices' tails (`tailFadeTauS`) and caps
// simultaneous voices at `maxVoices`, stealing the oldest with a click-free
// fade (`stealFadeS`). A single shot or the last shot of a burst rings out whole.
import laserOgg from '../../assets/audio/sfx/rider_laser.ogg?url';
import laserAac from '../../assets/audio/sfx/rider_laser.m4a?url';
import oneOgg from '../../assets/audio/sfx/one_blast.ogg?url';
import oneAac from '../../assets/audio/sfx/one_blast.m4a?url';
import shot1Ogg from '../../assets/audio/sfx/earth_shot_level_1.ogg?url';
import shot1Aac from '../../assets/audio/sfx/earth_shot_level_1.m4a?url';
import shot2Ogg from '../../assets/audio/sfx/earth_shot_level_2.ogg?url';
import shot2Aac from '../../assets/audio/sfx/earth_shot_level_2.m4a?url';
import shot3Ogg from '../../assets/audio/sfx/earth_shot_level_3.ogg?url';
import shot3Aac from '../../assets/audio/sfx/earth_shot_level_3.m4a?url';
import armour1Ogg from '../../assets/audio/sfx/earth_armour_shot_level_1.ogg?url';
import armour1Aac from '../../assets/audio/sfx/earth_armour_shot_level_1.m4a?url';
import armour2Ogg from '../../assets/audio/sfx/earth_armour_shot_level_2.ogg?url';
import armour2Aac from '../../assets/audio/sfx/earth_armour_shot_level_2.m4a?url';
import armour3Ogg from '../../assets/audio/sfx/earth_armour_shot_level_3.ogg?url';
import armour3Aac from '../../assets/audio/sfx/earth_armour_shot_level_3.m4a?url';
import {
	RIDER_LASER_CLIP,
	RIDER_LASER_SOUND,
	riderLaserClipFor,
	riderLaserGain,
	voicesToSteal,
	type EarthShotClipName,
	type EarthShotWeapon
} from '../core/audio/riderLaser';
import type { EngineAudio } from './engineAudio';

/** Built URLs of David's Earth gun clips: OGG and AAC twins for Safari. */
export const RIDER_LASER_URLS = {
	rider_laser: { ogg: laserOgg, aac: laserAac },
	one_blast: { ogg: oneOgg, aac: oneAac },
	earth_shot_level_1: { ogg: shot1Ogg, aac: shot1Aac },
	earth_shot_level_2: { ogg: shot2Ogg, aac: shot2Aac },
	earth_shot_level_3: { ogg: shot3Ogg, aac: shot3Aac },
	earth_armour_shot_level_1: { ogg: armour1Ogg, aac: armour1Aac },
	earth_armour_shot_level_2: { ogg: armour2Ogg, aac: armour2Aac },
	earth_armour_shot_level_3: { ogg: armour3Ogg, aac: armour3Aac }
} as const satisfies Record<EarthShotClipName, { readonly ogg: string; readonly aac: string }>;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = RIDER_LASER_URLS;

export interface RiderLaserAudio {
	/**
	 * Fetches and decodes `clip` (defaults to base `rider_laser`) once the bus
	 * exists, ahead of the first shot at that upgrade level on Earth.
	 */
	warm(clip?: EarthShotClipName): void;
	/**
	 * Plays one shot of David's recording for `weapon` at `level` (0..3).
	 * Returns true when handled (played, or silent because audio is unavailable
	 * or suspended), or false before decode so the caller can fall back to the
	 * stand-in chirp. If its clip is still decoding, falls back to
	 * `rider_laser` when decoded so the first shot still sounds like David's gun.
	 */
	fire(weapon?: EarthShotWeapon, level?: number): boolean;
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
	const buffers = new Map<EarthShotClipName, AudioBuffer>();
	const asked = new Set<EarthShotClipName>();
	/** Voices still competing for the polyphony cap, oldest first. */
	const active: Voice[] = [];
	/** Every live voice (including ones finishing a steal fade) for clean stop/reset. */
	const live = new Set<Voice>();

	function bindContext(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		asked.clear();
		active.length = 0;
		live.clear();
	}

	function loadClip(ctx: AudioContext, clip: EarthShotClipName) {
		bindContext(ctx);
		if (buffers.has(clip) || asked.has(clip)) return;
		asked.add(clip);
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		const urls = RIDER_LASER_URLS[clip];
		void get(vorbis ? urls.ogg : urls.aac)
			.catch(() => get(vorbis ? urls.aac : urls.ogg))
			.then((decoded) => {
				if (made === ctx) buffers.set(clip, decoded);
			})
			.catch((error: unknown) => console.warn(`Earth gun sound (${clip}) unavailable:`, error));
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
		warm(clip: EarthShotClipName = RIDER_LASER_CLIP.name) {
			const bus = engine.bus();
			if (bus) loadClip(bus.ctx, clip);
		},
		fire(weapon: EarthShotWeapon = 'blaster', level = 0) {
			const bus = engine.bus();
			if (!bus) return true;
			const { ctx, out } = bus;
			const want = riderLaserClipFor(weapon, level);
			loadClip(ctx, want);
			if (want !== RIDER_LASER_CLIP.name) loadClip(ctx, RIDER_LASER_CLIP.name);
			if (ctx.state !== 'running') return true;
			const played: EarthShotClipName = buffers.has(want) ? want : RIDER_LASER_CLIP.name;
			const buffer = buffers.get(played);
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
			const gain = riderLaserGain(undefined, played);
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
