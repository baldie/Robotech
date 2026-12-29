// Rooftop bird sounds on Earth (#3467): David's `earth_birds_1` and
// `earth_birds_2` played on the engine's outside bus (so walls muffle them
// indoors, #719, while Sound mute, hidden-tab suspend and MIA hush cover them).
// core/audio/birds decides which takes, gains, stereo pan and rate play from
// step.birds; this fetches, decodes, enforces the voice cap, plays with
// click-free fades and stops cleanly on run reset.
import birds1Ogg from '../../assets/audio/sfx/earth_birds_1.ogg?url';
import birds1Aac from '../../assets/audio/sfx/earth_birds_1.m4a?url';
import birds2Ogg from '../../assets/audio/sfx/earth_birds_2.ogg?url';
import birds2Aac from '../../assets/audio/sfx/earth_birds_2.m4a?url';
import {
	BIRD_SOUND,
	BIRDS_IDLE,
	birdStepCues,
	type BirdClip,
	type BirdSoundState
} from '../core/audio/birds';
import type { Ear } from '../core/audio/intruder';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const BIRD_URLS: Readonly<Record<BirdClip, { readonly ogg: string; readonly aac: string }>> =
	{
		earth_birds_1: { ogg: birds1Ogg, aac: birds1Aac },
		earth_birds_2: { ogg: birds2Ogg, aac: birds2Aac }
	};

export const lazySfx = BIRD_URLS;

export interface BirdAudio {
	/** Fetches the clips once the bus exists, ahead of the first startled flock on Earth. */
	warm(): void;
	/** One step's `birds` event: plays any startled flocks in earshot, nearest first. */
	step(birds: RunStep['birds'], ear: Ear | null): void;
	/** Fades out any active bird sounds (e.g. on run restart). */
	stop(): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createBirdAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ lowPower = false, random = Math.random }: { lowPower?: boolean; random?: () => number } = {}
): BirdAudio {
	const maxVoices = lowPower ? BIRD_SOUND.voices.lowPower : BIRD_SOUND.voices.desktop;
	const buffers = new Map<BirdClip, AudioBuffer>();
	const voices: Voice[] = [];
	let made: AudioContext | null = null;
	let state: BirdSoundState = BIRDS_IDLE;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		voices.length = 0;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(BIRD_URLS) as BirdClip[]) {
			const u = BIRD_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Earth bird sound ${clip} unavailable:`, error));
		}
	}

	function fadeOut(ctx: AudioContext, voice: Voice) {
		const t = ctx.currentTime;
		const param = voice.env.gain;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.setTargetAtTime(0, t, BIRD_SOUND.fadeOutS / 3);
		voice.source.stop(t + BIRD_SOUND.fadeOutS * 2);
	}

	function stopAll() {
		state = BIRDS_IDLE;
		if (!made || !voices.length) return;
		for (const voice of voices) fadeOut(made, voice);
		voices.length = 0;
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(birds, ear) {
			if (!birds?.startled.length || !ear) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const next = birdStepCues(state, birds, ear, random, maxVoices);
			state = next.state;
			if (!next.cues.length) return;
			const target = bus.outside ?? bus.out;
			const t = ctx.currentTime;
			const { fadeInS, fadeOutS } = BIRD_SOUND;
			for (const cue of next.cues) {
				const buffer = buffers.get(cue.clip);
				if (!buffer) continue;
				while (voices.length >= maxVoices) {
					const oldest = voices.shift();
					if (oldest) fadeOut(ctx, oldest);
				}
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				if (source.playbackRate) source.playbackRate.value = cue.rate;
				const env = ctx.createGain();
				env.gain.value = 0;
				env.gain.setValueAtTime(0, t);
				env.gain.linearRampToValueAtTime(cue.gain, t + fadeInS);
				const end = t + buffer.duration / cue.rate;
				env.gain.setValueAtTime(cue.gain, Math.max(t + fadeInS, end - fadeOutS));
				env.gain.linearRampToValueAtTime(0, end);
				const pan =
					cue.pan !== 0 && typeof ctx.createStereoPanner === 'function'
						? ctx.createStereoPanner()
						: null;
				source.connect(env);
				if (pan) {
					pan.pan.value = cue.pan;
					env.connect(pan);
					pan.connect(target);
				} else env.connect(target);
				const voice: Voice = { source, env, pan };
				voices.push(voice);
				source.onended = () => {
					source.disconnect();
					env.disconnect();
					pan?.disconnect();
					const at = voices.indexOf(voice);
					if (at >= 0) voices.splice(at, 1);
				};
				source.start(t);
			}
		},
		stop: stopAll
	};
}
