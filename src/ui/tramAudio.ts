// The trams' running sound (#1016): David's monorail loop, one voice per
// train, on the engine's bus (the outside bus when there is one, so the walls
// muffle it with the pilot indoors, #3795) so the Sound mute, the hidden-tab suspend and the
// MIA hush cover it. core/audio/tram says how loud, from which side and at
// what pitch; this fetches and decodes the file and keeps the voices.
import tramOgg from '../../assets/audio/sfx/monorail_movement_loop.ogg?url';
import tramAac from '../../assets/audio/sfx/monorail_movement_loop.m4a?url';
import { TRAM_SOUND, tramVoice, type TramEar } from '../core/audio/tram';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const TRAM_URLS = { monorail_movement_loop: { ogg: tramOgg, aac: tramAac } } as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = TRAM_URLS;

/** A train as the sound reads it: where its middle is and how fast it goes. */
export interface TrainHeard {
	readonly at: Vec3;
	readonly speed: number;
}

export interface TramAudio {
	/** Each frame: every train (by track), its top speed, and the ear. Starts, follows and stops each voice. */
	frame(trains: readonly TrainHeard[], top: number, ear: TramEar | null): void;
	/** How many voices sound now (for the checks). */
	readonly playing: number;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createTramAudio(engine: Pick<EngineAudio, 'bus'>): TramAudio {
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	const voices = new Map<number, Voice>();

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = TRAM_URLS.monorail_movement_loop;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		return get(vorbis ? ogg : aac).catch((first: unknown) =>
			get(vorbis ? aac : ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffer = null;
		voices.clear();
		decode(ctx)
			.then((decoded) => {
				if (made === ctx) buffer = decoded;
			})
			.catch((error: unknown) => console.warn('Tram sound unavailable:', error));
	}

	function start(ctx: AudioContext, out: AudioNode, k: number, rate: number) {
		if (!buffer) return;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.playbackRate.setValueAtTime(rate, ctx.currentTime);
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, ctx.currentTime);
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		source.connect(gain);
		if (pan) {
			gain.connect(pan);
			pan.connect(out);
		} else gain.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			pan?.disconnect();
		};
		// Each train from its own place in the loop, so two never beat in step.
		source.start(0, (k * 1.7) % Math.max(0.1, buffer.duration));
		voices.set(k, { source, gain, pan });
	}

	function stop(ctx: AudioContext, k: number) {
		const voice = voices.get(k);
		if (!voice) return;
		const t = ctx.currentTime;
		const g = voice.gain.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + TRAM_SOUND.glideS * 2);
		voice.source.stop(t + TRAM_SOUND.glideS * 2 + 0.01);
		voices.delete(k);
	}

	return {
		frame(trains, top, ear) {
			const bus = engine.bus();
			if (!bus) return;
			const ctx = bus.ctx;
			if (!trains.length) {
				for (const k of [...voices.keys()]) stop(ctx, k);
				return;
			}
			load(ctx);
			trains.forEach((train, k) => {
				const heard = tramVoice(train.at, train.speed, top, ear);
				if (heard.gain <= 0) {
					stop(ctx, k);
					return;
				}
				if (!voices.has(k)) start(ctx, bus.outside ?? bus.out, k, heard.rate);
				const voice = voices.get(k);
				if (!voice) return;
				const t = ctx.currentTime;
				voice.gain.gain.setTargetAtTime(heard.gain, t, TRAM_SOUND.glideS / 3);
				voice.pan?.pan.setTargetAtTime(heard.pan, t, TRAM_SOUND.glideS / 3);
				voice.source.playbackRate.setTargetAtTime(heard.rate, t, TRAM_SOUND.glideS / 3);
			});
		},
		get playing() {
			return voices.size;
		}
	};
}
