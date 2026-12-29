// The Cyclone's badly-hurt warning (#3462). Cut from two of David's city sounds, on
// the engine's bus so the Sound mute, the MIA hush and the hidden-tab suspend cover
// it. core/audio/cycloneWarning says what plays for each step's word; this fetches,
// decodes and plays.
import scrapeOgg from '../../assets/audio/sfx/car_scrape_1.ogg?url';
import scrapeAac from '../../assets/audio/sfx/car_scrape_1.m4a?url';
import alarmOgg from '../../assets/audio/sfx/veritech_damage_warning.ogg?url';
import alarmAac from '../../assets/audio/sfx/veritech_damage_warning.m4a?url';
import {
	warningGain,
	warningParts,
	type WarningClip,
	type WarningPart
} from '../core/audio/cycloneWarning';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const WARNING_URLS: Readonly<Record<WarningClip, { ogg: string; aac: string }>> = {
	car_scrape_1: { ogg: scrapeOgg, aac: scrapeAac },
	veritech_damage_warning: { ogg: alarmOgg, aac: alarmAac }
};

export interface CycloneWarningAudio {
	/** Fetches the clips once the bus exists; asked again, nothing. */
	warm(): void;
	/** One step's word: its warning, once. */
	step(step: Pick<RunStep, 'armour'>): void;
	/** Cuts any active or queued warning voices: a run restart (#3792). */
	stop(): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly at: number;
}

export function createCycloneWarningAudio(engine: Pick<EngineAudio, 'bus'>): CycloneWarningAudio {
	const buffers = new Map<WarningClip, AudioBuffer>();
	const voices = new Set<Voice>();
	let made: AudioContext | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		voices.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(WARNING_URLS) as WarningClip[]) {
			const { ogg, aac } = WARNING_URLS[clip];
			get(vorbis ? ogg : aac)
				.catch(() => get(vorbis ? aac : ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Warning sound ${clip} unavailable:`, error));
		}
	}

	function play(ctx: AudioContext, out: AudioNode, part: WarningPart) {
		const buffer = buffers.get(part.clip);
		if (!buffer) return;
		const at = ctx.currentTime + part.delayS;
		const end = at + part.take;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		const gain = ctx.createGain();
		const level = warningGain(part);
		gain.gain.value = 0;
		gain.gain.setValueAtTime(level, at);
		gain.gain.setValueAtTime(level, end - part.fadeS);
		gain.gain.linearRampToValueAtTime(0, end);
		gain.connect(out);
		source.connect(gain);
		const voice: Voice = { source, gain, at };
		source.onended = () => {
			voices.delete(voice);
			for (const node of [source, gain]) node.disconnect();
		};
		source.start(at, part.from, part.take);
		voices.add(voice);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(step) {
			const parts = warningParts(step);
			if (!parts.length) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			for (const part of parts) play(ctx, out, part);
		},
		stop() {
			if (!made || !voices.size) return;
			const t = made.currentTime;
			for (const voice of voices) {
				const param = voice.gain.gain;
				param.cancelScheduledValues(t);
				if (t < voice.at) {
					param.setValueAtTime(0, t);
					voice.source.stop(t);
				} else {
					param.setValueAtTime(param.value, t);
					param.setTargetAtTime(0, t, 0.02);
					voice.source.stop(t + 0.12);
				}
			}
			voices.clear();
		}
	};
}
