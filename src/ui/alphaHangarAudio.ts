/**
 * The Alpha Fighter's hangar, heard (#4362): the cloth dragged off it, the Beta's
 * stirring, and the jet's engines catching when its repair is done. Made here out of
 * noise and two tones: no recording of David's fits, and there is none to fetch. The
 * scrap going in is a salvage's own sounds (./scrapAudio).
 *
 * Played on the engine's bus, so Sound mute, the hidden tab and MIA's hush cover it.
 * Every level is a guess (taste:audio), not yet heard by David.
 */
import { alarmVoice } from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import type { HangarTold } from '../core/earth/alphaHangar';
import type { EngineAudio } from './engineAudio';

/** Each sweep of noise: how long (s), how loud, and the band it runs through (Hz), start to end. */
const SWEEPS = {
	uncovered: { lasts: 1.7, gain: 0.34, from: 520, to: 1900 },
	stirred: { lasts: 0.9, gain: 0.12, from: 380, to: 700 },
	ready: { lasts: 3.4, gain: 0.3, from: 180, to: 2400 }
} as const;
type Sweep = keyof typeof SWEEPS;

export interface AlphaHangarAudio {
	play(told: HangarTold, ear: Ear | null): void;
}

export function createAlphaHangarAudio(engine: Pick<EngineAudio, 'bus'>): AlphaHangarAudio {
	let noise: { ctx: AudioContext; buffer: AudioBuffer } | null = null;
	const hiss = (ctx: AudioContext): AudioBuffer => {
		if (noise?.ctx === ctx) return noise.buffer;
		const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		noise = { ctx, buffer };
		return buffer;
	};
	function sweep(ctx: AudioContext, to: AudioNode, what: Sweep) {
		const { lasts, gain, from, to: end } = SWEEPS[what];
		const t = ctx.currentTime;
		const level = ctx.createGain();
		level.gain.setValueAtTime(0, t);
		level.gain.linearRampToValueAtTime(gain, t + lasts * (what === 'ready' ? 0.6 : 0.25));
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
		const { lasts } = SWEEPS.ready;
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
	return {
		play({ at, uncovered, stirred, stage }, ear) {
			const ready = stage === 3;
			if (!uncovered && !stirred && !ready) return;
			const voice = alarmVoice(at, ear);
			const bus = voice.gain > 0.001 ? engine.bus() : null;
			if (!bus) return;
			const { ctx, out } = bus;
			const level = ctx.createGain();
			level.gain.value = voice.gain;
			if (typeof ctx.createStereoPanner === 'function') {
				const pan = ctx.createStereoPanner();
				pan.pan.value = voice.pan;
				level.connect(pan).connect(out);
			} else level.connect(out);
			if (uncovered) sweep(ctx, level, 'uncovered');
			if (stirred) sweep(ctx, level, 'stirred');
			if (!ready) return;
			sweep(ctx, level, 'ready');
			whine(ctx, level);
		}
	};
}
