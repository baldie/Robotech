/**
 * The wind of the sandstorm at the edge of the Earth town's world (#3464,
 * #2899, core/earth/storm `stormWind`): David's `earth_storm_loop`, fetched the
 * first time you near it and looped seamlessly inside its guard bands. Plays on
 * the engine's outside bus, so Sound mute, the hidden tab, MIA's hush and
 * indoor muffling (#719) all cover it.
 *
 * core/audio/wind sets the level; this fetches, decodes and keeps the one voice.
 */
import windOgg from '../../assets/audio/sfx/earth_storm_loop.ogg?url';
import windAac from '../../assets/audio/sfx/earth_storm_loop.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import { WIND, windGain } from '../core/audio/wind';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const WIND_URLS = { earth_storm_loop: { ogg: windOgg, aac: windAac } } as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = WIND_URLS;
const LOOP = loops.earth_storm_loop;

export interface WindAudio {
	/** Every frame: how hard it blows where you are, 0 (silence) to 1. */
	frame(wind: number): void;
}

interface Voice {
	readonly ctx: AudioContext;
	readonly gain: GainNode;
	readonly source: AudioBufferSourceNode;
}

export function createWindAudio(engine: Pick<EngineAudio, 'bus'>): WindAudio {
	let voice: Voice | null = null;
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = WIND_URLS.earth_storm_loop;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		// If the codec canPlayType chose will not decode, the other gets one try.
		return get(vorbis ? ogg : aac).catch((first: unknown) =>
			get(vorbis ? aac : ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffer = null;
		decode(ctx)
			.then((decoded) => {
				if (made === ctx) buffer = decoded;
			})
			.catch((error: unknown) => console.warn('The storm wind is unavailable:', error));
	}

	function start(ctx: AudioContext, out: AudioNode, audio: AudioBuffer): Voice {
		const t = ctx.currentTime;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);
		gain.connect(out);
		const source = ctx.createBufferSource();
		source.buffer = audio;
		source.loop = true;
		source.loopStart = LOOP.start;
		source.loopEnd = LOOP.end;
		source.connect(gain);
		source.start(t, LOOP.start);
		return { ctx, gain, source };
	}

	function stop(v: Voice) {
		const t = v.ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setTargetAtTime(0, t, WIND.glideS / 3);
		v.source.onended = () => {
			v.source.disconnect();
			v.gain.disconnect();
		};
		v.source.stop(t + WIND.glideS * 2);
	}

	return {
		frame(wind) {
			const level = windGain(wind);
			const bus = level > 0 ? engine.bus() : null;
			if (voice && voice.ctx !== bus?.ctx) {
				stop(voice);
				voice = null;
			}
			if (!bus) return;
			const { ctx } = bus;
			load(ctx);
			// A suspended context (a hidden tab) changes nothing; it picks up where it was.
			if (ctx.state !== 'running') return;
			if (!buffer) return;
			voice ??= start(ctx, bus.outside ?? bus.out, buffer);
			voice.gain.gain.setTargetAtTime(level, ctx.currentTime, WIND.glideS / 3);
		}
	};
}
