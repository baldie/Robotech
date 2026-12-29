// An Invid wave setting out, and one being over (#3453): cut from two of David's
// city sounds, on the engine's bus so the Sound mute, the MIA hush and the
// hidden-tab suspend cover them. Straight onto it, not through the walls indoors:
// it is what sends the player to cover, so it must be heard there too.
// core/audio/waveSound says what plays for each step; this fetches, decodes and plays.
import doorsOgg from '../../assets/audio/sfx/blast_doors.ogg?url';
import doorsAac from '../../assets/audio/sfx/blast_doors.m4a?url';
import hatchOgg from '../../assets/audio/sfx/exiting_veritech.ogg?url';
import hatchAac from '../../assets/audio/sfx/exiting_veritech.m4a?url';
import {
	waveCue,
	waveGain,
	waveSeconds,
	type WaveClip,
	type WaveCue
} from '../core/audio/waveSound';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const WAVE_URLS: Readonly<Record<WaveClip, { ogg: string; aac: string }>> = {
	blast_doors: { ogg: doorsOgg, aac: doorsAac },
	exiting_veritech: { ogg: hatchOgg, aac: hatchAac }
};

export interface WaveSoundAudio {
	/** Fetches the clips once the bus exists; asked again, nothing. */
	warm(): void;
	/** One step's word: its sound, once. */
	step(step: Pick<RunStep, 'waves'>): void;
	/** How many have been played, for a headless check. */
	readonly played: number;
}

export function createWaveSoundAudio(engine: Pick<EngineAudio, 'bus'>): WaveSoundAudio {
	const buffers = new Map<WaveClip, AudioBuffer>();
	let made: AudioContext | null = null;
	let played = 0;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(WAVE_URLS) as WaveClip[]) {
			const { ogg, aac } = WAVE_URLS[clip];
			get(vorbis ? ogg : aac)
				.catch(() => get(vorbis ? aac : ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Wave sound ${clip} unavailable:`, error));
		}
	}

	function play(ctx: AudioContext, out: AudioNode, cue: WaveCue) {
		const buffer = buffers.get(cue.clip);
		if (!buffer) return;
		const at = ctx.currentTime + cue.delayS;
		const end = at + waveSeconds(cue);
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = cue.rate;
		const high = ctx.createBiquadFilter();
		high.type = 'highpass';
		high.frequency.value = cue.above;
		const low = ctx.createBiquadFilter();
		low.type = 'lowpass';
		low.frequency.value = cue.below;
		const gain = ctx.createGain();
		const level = waveGain(cue);
		gain.gain.setValueAtTime(0, at);
		gain.gain.linearRampToValueAtTime(level, at + cue.swellS);
		gain.gain.setValueAtTime(level, end - cue.fadeS);
		gain.gain.linearRampToValueAtTime(0, end);
		source.connect(high).connect(low).connect(gain).connect(out);
		source.onended = () => {
			for (const node of [source, high, low, gain]) node.disconnect();
		};
		source.start(at, cue.from, cue.take);
		played++;
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(step) {
			const cue = waveCue(step);
			const bus = cue && engine.bus();
			if (!bus) return;
			load(bus.ctx);
			if (bus.ctx.state === 'running') play(bus.ctx, bus.out, cue);
		},
		get played() {
			return played;
		}
	};
}
