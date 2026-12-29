// The Cyclone's two warnings (#3462): its tank nearly empty, and badly hurt. Cut
// from three of David's city sounds, on the engine's bus so the Sound mute, the
// MIA hush and the hidden-tab suspend cover them. core/audio/cycloneWarning says
// what plays for each step's word; this fetches, decodes and plays.
import chimeOgg from '../../assets/audio/sfx/arrival_and_departure_chime.ogg?url';
import chimeAac from '../../assets/audio/sfx/arrival_and_departure_chime.m4a?url';
import scrapeOgg from '../../assets/audio/sfx/car_scrape_1.ogg?url';
import scrapeAac from '../../assets/audio/sfx/car_scrape_1.m4a?url';
import alarmOgg from '../../assets/audio/sfx/veritech_damage_warning.ogg?url';
import alarmAac from '../../assets/audio/sfx/veritech_damage_warning.m4a?url';
import {
	warningGain,
	warningParts,
	warningSeconds,
	type WarningClip,
	type WarningPart
} from '../core/audio/cycloneWarning';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const WARNING_URLS: Readonly<Record<WarningClip, { ogg: string; aac: string }>> = {
	arrival_and_departure_chime: { ogg: chimeOgg, aac: chimeAac },
	car_scrape_1: { ogg: scrapeOgg, aac: scrapeAac },
	veritech_damage_warning: { ogg: alarmOgg, aac: alarmAac }
};

export interface CycloneWarningAudio {
	/** Fetches the clips once the bus exists; asked again, nothing. */
	warm(): void;
	/** One step's word: its warnings, once each. */
	step(step: Pick<RunStep, 'cells' | 'armour'>): void;
}

export function createCycloneWarningAudio(engine: Pick<EngineAudio, 'bus'>): CycloneWarningAudio {
	const buffers = new Map<WarningClip, AudioBuffer>();
	let made: AudioContext | null = null;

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
		const end = at + warningSeconds(part);
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.playbackRate.value = part.rate;
		const gain = ctx.createGain();
		const level = warningGain(part);
		gain.gain.setValueAtTime(level, at);
		gain.gain.setValueAtTime(level, end - part.fadeS);
		gain.gain.linearRampToValueAtTime(0, end);
		gain.connect(out);
		let filter: BiquadFilterNode | null = null;
		if (part.above) {
			filter = ctx.createBiquadFilter();
			filter.type = 'highpass';
			filter.frequency.value = part.above;
			source.connect(filter);
			filter.connect(gain);
		} else source.connect(gain);
		source.onended = () => {
			for (const node of [source, filter, gain]) node?.disconnect();
		};
		source.start(at, part.from, part.take);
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
		}
	};
}
