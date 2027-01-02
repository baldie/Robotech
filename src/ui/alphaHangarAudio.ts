/**
 * The Alpha Fighter's hangar, heard (#4362): the cloth coming off a jet, which is
 * David's own recording (#4493, core/audio/jetCloth), and the jet's engines catching
 * when its repair is done, made here out of noise and two tones. The Beta's cloth
 * stirs without a sound. The scrap going in is a salvage's own sounds (./scrapAudio).
 *
 * Played on the engine's bus, so Sound mute, the hidden tab and MIA's hush cover it.
 * Every level is a guess (taste:audio), not yet heard by David.
 */
import clothOgg from '../../assets/audio/sfx/cloth_unfurl.ogg?url';
import clothAac from '../../assets/audio/sfx/cloth_unfurl.m4a?url';
import { alarmVoice } from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import { jetClothGain } from '../core/audio/jetCloth';
import type { HangarTold } from '../core/earth/alphaHangar';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** The cloth's built URLs: the OGG and its AAC twin for Safari. */
export const JET_CLOTH_URLS = { cloth_unfurl: { ogg: clothOgg, aac: clothAac } } as const;
/** The audio check's list of these files (ui/lazySfxFiles). */
export const lazySfx = JET_CLOTH_URLS;

/** The engines' sweep of noise: how long (s), how loud, and the band it runs through (Hz), start to end. */
const READY = { lasts: 3.4, gain: 0.3, from: 180, to: 2400 } as const;
/** Hangar raid alarm klaxon (#4369): three urgent two-tone pulses heard across the whole town. */
const RAID_WARN = { pulses: 3, step: 0.34, lasts: 0.24, high: 740, low: 520, gain: 0.18 } as const;
/** Hangar door smashed (#4369): heavy metallic crash + low groan, audible across town and louder up close. */
const DOOR_CRASH = {
	lasts: 0.95,
	noiseGain: 0.3,
	toneFrom: 165,
	toneTo: 42,
	toneGain: 0.24
} as const;
/** How fast the cloth follows the camera as it turns and moves (s), and how fast it is cut (s). */
const FOLLOW_TAU = 0.05;
const CUT_S = 0.05;

export interface AlphaHangarAudio {
	/** Fetches the cloth, once the bus exists, ahead of anybody pulling it. */
	warm(): void;
	play(told: HangarTold, ear: Ear | null): void;
	/** The cloth starts to come off the jet that stands at `at`: the Alpha, or the Beta (#4372). */
	cloth(at: Vec3, ear: Ear | null): void;
	/** Keeps a cloth still sounding at its jet as the camera turns and moves. */
	frame(ear: Ear | null): void;
	/** Cuts a cloth still sounding: the run is over, or begins again. */
	stop(): void;
}

interface ClothVoice {
	readonly at: Vec3;
	readonly source: AudioBufferSourceNode;
	readonly level: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createAlphaHangarAudio(engine: Pick<EngineAudio, 'bus'>): AlphaHangarAudio {
	let cloth: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	const voices = new Set<ClothVoice>();
	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		cloth = null;
		voices.clear();
		const { ogg, aac } = JET_CLOTH_URLS.cloth_unfurl;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		get(vorbis ? ogg : aac)
			.catch(() => get(vorbis ? aac : ogg))
			.then((buffer) => {
				if (made === ctx) cloth = buffer;
			})
			.catch((error: unknown) => console.warn('The hangar’s cloth sound is unavailable:', error));
	}
	/** A gain and a pan to `out`: the pan null where there is none to be had. */
	function placed(ctx: AudioContext, out: AudioNode, gain: number, side: number) {
		const level = ctx.createGain();
		level.gain.value = gain;
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		if (pan) {
			pan.pan.value = side;
			level.connect(pan).connect(out);
		} else level.connect(out);
		return { level, pan };
	}
	function unfurl(at: Vec3, ear: Ear | null) {
		const heard = alarmVoice(at, ear);
		const bus = heard.gain > 0.001 ? engine.bus() : null;
		if (!bus) return;
		const { ctx, out } = bus;
		load(ctx);
		if (!cloth || ctx.state !== 'running') return;
		const { level, pan } = placed(ctx, out, heard.gain * jetClothGain(), heard.pan);
		const source = ctx.createBufferSource();
		source.buffer = cloth;
		source.connect(level);
		const voice = { at, source, level, pan };
		voices.add(voice);
		source.onended = () => {
			voices.delete(voice);
			[source, level, pan].forEach((n) => n?.disconnect());
		};
		source.start(ctx.currentTime);
	}

	let noise: { ctx: AudioContext; buffer: AudioBuffer } | null = null;
	const hiss = (ctx: AudioContext): AudioBuffer => {
		if (noise?.ctx === ctx) return noise.buffer;
		const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		noise = { ctx, buffer };
		return buffer;
	};
	function sweep(ctx: AudioContext, to: AudioNode) {
		const { lasts, gain, from, to: end } = READY;
		const t = ctx.currentTime;
		const level = ctx.createGain();
		level.gain.setValueAtTime(0, t);
		level.gain.linearRampToValueAtTime(gain, t + lasts * 0.6);
		level.gain.linearRampToValueAtTime(0, t + lasts);
		const band = ctx.createBiquadFilter();
		band.type = 'bandpass';
		band.frequency.setValueAtTime(from, t);
		band.frequency.exponentialRampToValueAtTime(end, t + lasts * 0.7);
		const source = ctx.createBufferSource();
		source.buffer = hiss(ctx);
		source.loop = true;
		source.connect(band).connect(level).connect(to);
		source.start(t);
		source.stop(t + lasts);
		source.onended = () => [source, band, level].forEach((n) => n.disconnect());
	}
	/** The turbines under it, winding up. */
	function whine(ctx: AudioContext, to: AudioNode) {
		const { lasts } = READY;
		const t = ctx.currentTime;
		for (const [low, high, gain] of [
			[55, 210, 0.16],
			[330, 1240, 0.035]
		] as const) {
			const level = ctx.createGain();
			level.gain.setValueAtTime(0, t);
			level.gain.linearRampToValueAtTime(gain, t + lasts * 0.5);
			level.gain.linearRampToValueAtTime(0, t + lasts);
			const tone = ctx.createOscillator();
			tone.type = 'triangle';
			tone.frequency.setValueAtTime(low, t);
			tone.frequency.exponentialRampToValueAtTime(high, t + lasts * 0.8);
			tone.connect(level).connect(to);
			tone.start(t);
			tone.stop(t + lasts);
			tone.onended = () => [tone, level].forEach((n) => n.disconnect());
		}
	}
	/** Urgent hangar raid klaxon (#4369), audible everywhere across town. */
	function raidKlaxon(ctx: AudioContext, to: AudioNode) {
		const { pulses, step, lasts, high, low, gain } = RAID_WARN;
		for (let k = 0; k < pulses; k++) {
			const t = ctx.currentTime + k * step;
			const level = ctx.createGain();
			level.gain.setValueAtTime(0, t);
			level.gain.linearRampToValueAtTime(gain, t + 0.02);
			level.gain.setValueAtTime(gain, t + lasts * 0.72);
			level.gain.linearRampToValueAtTime(0, t + lasts);
			const band = ctx.createBiquadFilter();
			band.type = 'bandpass';
			band.frequency.setValueAtTime(950, t);
			const tone = ctx.createOscillator();
			tone.type = 'sawtooth';
			tone.frequency.setValueAtTime(high, t);
			tone.frequency.setValueAtTime(low, t + lasts * 0.5);
			tone.connect(band).connect(level).connect(to);
			tone.start(t);
			tone.stop(t + lasts);
			tone.onended = () => [tone, band, level].forEach((n) => n.disconnect());
		}
	}
	/** Heavy metallic crash as the hangar doors go (#4369). */
	function doorCrash(ctx: AudioContext, to: AudioNode, loud: number) {
		const { lasts, noiseGain, toneFrom, toneTo, toneGain } = DOOR_CRASH;
		const t = ctx.currentTime;
		const nGain = ctx.createGain();
		nGain.gain.setValueAtTime(noiseGain * loud, t);
		nGain.gain.exponentialRampToValueAtTime(0.001, t + lasts);
		const band = ctx.createBiquadFilter();
		band.type = 'bandpass';
		band.frequency.setValueAtTime(620, t);
		band.frequency.exponentialRampToValueAtTime(140, t + lasts);
		const src = ctx.createBufferSource();
		src.buffer = hiss(ctx);
		src.connect(band).connect(nGain).connect(to);
		src.start(t);
		src.stop(t + lasts);
		src.onended = () => [src, band, nGain].forEach((n) => n.disconnect());

		const tGain = ctx.createGain();
		tGain.gain.setValueAtTime(toneGain * loud, t);
		tGain.gain.exponentialRampToValueAtTime(0.001, t + lasts * 0.85);
		const tone = ctx.createOscillator();
		tone.type = 'triangle';
		tone.frequency.setValueAtTime(toneFrom, t);
		tone.frequency.exponentialRampToValueAtTime(toneTo, t + lasts * 0.85);
		tone.connect(tGain).connect(to);
		tone.start(t);
		tone.stop(t + lasts * 0.85);
		tone.onended = () => [tone, tGain].forEach((n) => n.disconnect());
	}
	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		play({ at, uncovered, stage, raidWarn, breached, jetDamaged }, ear) {
			if (uncovered) unfurl(at, ear);
			if (raidWarn || breached || jetDamaged) {
				const bus = engine.bus();
				if (bus) {
					if (raidWarn) raidKlaxon(bus.ctx, bus.out);
					if (breached) {
						// Heard loud up close and as a distant alarm crash across town.
						const near = alarmVoice(at, ear).gain;
						doorCrash(bus.ctx, bus.out, Math.max(0.45, near));
					}
					if (jetDamaged) {
						const near = alarmVoice(at, ear).gain;
						if (near > 0.001) doorCrash(bus.ctx, bus.out, near * 0.85);
					}
				}
			}
			if (stage !== 3) return;
			const heard = alarmVoice(at, ear);
			const bus = heard.gain > 0.001 ? engine.bus() : null;
			if (!bus) return;
			const { level } = placed(bus.ctx, bus.out, heard.gain, heard.pan);
			sweep(bus.ctx, level);
			whine(bus.ctx, level);
		},
		cloth: unfurl,
		frame(ear) {
			if (!made) return;
			for (const { at, level, pan } of voices) {
				const heard = alarmVoice(at, ear);
				level.gain.setTargetAtTime(heard.gain * jetClothGain(), made.currentTime, FOLLOW_TAU);
				pan?.pan.setTargetAtTime(heard.pan, made.currentTime, FOLLOW_TAU);
			}
		},
		stop() {
			if (!made) return;
			for (const { source, level } of voices) {
				level.gain.setTargetAtTime(0, made.currentTime, CUT_S / 3);
				source.stop(made.currentTime + CUT_S * 2);
			}
			voices.clear();
		}
	};
}
