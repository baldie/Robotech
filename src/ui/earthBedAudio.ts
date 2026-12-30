/**
 * The Earth biome's background sound (#3689, #3368 A): David's
 * `earth_ambiance_loop`, fetched only on Earth and looped seamlessly inside
 * its guard bands. Plays on the engine's outside bus, so Sound mute, hidden-
 * tab suspend, MIA hush, world cover and indoor muffling (#719) all cover it,
 * and fades out cleanly when the game pauses, ends or leaves Earth.
 *
 * core/audio/earthBed sets the level; this fetches, decodes and keeps the one voice.
 */
import bedOgg from '../../assets/audio/sfx/earth_ambiance_loop.ogg?url';
import bedAac from '../../assets/audio/sfx/earth_ambiance_loop.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import { EARTH_BED, EARTH_BED_CLIP, earthBedGain } from '../core/audio/earthBed';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const EARTH_BED_URLS = {
	[EARTH_BED_CLIP.name]: { ogg: bedOgg, aac: bedAac }
} as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = EARTH_BED_URLS;
const LOOP = loops.earth_ambiance_loop;

/** Gain steps smaller than this are inaudible: avoids scheduling redundant glides. */
const SETTLED = 1e-4;

export interface EarthBedAudio {
	/** Every frame: whether Earth play is active (on Earth, unpaused, not ended) and stormWind (0..1). */
	frame(active: boolean, stormWind?: number): void;
	/** Whether the loop voice is currently active, for checks. */
	readonly playing: boolean;
}

interface Voice {
	readonly ctx: AudioContext;
	readonly gain: GainNode;
	readonly source: AudioBufferSourceNode;
	target: number;
}

export function createEarthBedAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ level = 1 }: { level?: number } = {}
): EarthBedAudio {
	let voice: Voice | null = null;
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = EARTH_BED_URLS.earth_ambiance_loop;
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
			.catch((error: unknown) => console.warn('The Earth background sound is unavailable:', error));
	}

	function start(ctx: AudioContext, out: AudioNode, audio: AudioBuffer, target: number): Voice {
		const t = ctx.currentTime;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);
		gain.gain.setTargetAtTime(target, t, EARTH_BED.fadeInS / 3);
		gain.connect(out);
		const source = ctx.createBufferSource();
		source.buffer = audio;
		source.loop = true;
		source.loopStart = LOOP.start;
		source.loopEnd = LOOP.end;
		source.connect(gain);
		source.start(t, LOOP.start);
		return { ctx, gain, source, target };
	}

	function stop(v: Voice) {
		const t = v.ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setValueAtTime(v.gain.gain.value, t);
		v.gain.gain.setTargetAtTime(0, t, EARTH_BED.fadeOutS / 3);
		v.source.onended = () => {
			v.source.disconnect();
			v.gain.disconnect();
		};
		v.source.stop(t + EARTH_BED.fadeOutS * 2);
	}

	return {
		frame(active, stormWind = 0) {
			const target = earthBedGain(active, stormWind) * level;
			const bus = target > 0 ? engine.bus() : null;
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
			if (!voice) {
				voice = start(ctx, bus.outside ?? bus.out, buffer, target);
				return;
			}
			if (Math.abs(target - voice.target) < SETTLED) return;
			voice.target = target;
			voice.gain.gain.setTargetAtTime(target, ctx.currentTime, EARTH_BED.glideS / 3);
		},
		get playing() {
			return voice !== null;
		}
	};
}
