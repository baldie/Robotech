/**
 * The howl of a raid's hole sucking the city's air out (#2583,
 * core/waves/airRush): a loop of noise through two narrow bands, their pitch
 * wandering, over a low rush. It swells as the hole opens and is cut dead as
 * the shutter slams. Synthesised, as the spare bay's groan is
 * (ui/liftDeckAudio), so nothing is downloaded; on the engine's bus, so Sound
 * mute, the hidden tab and MIA's hush cover it, and muffled indoors with the
 * world outside.
 *
 * Taste call (audio): the level and the pitch are guesses, not yet heard by David.
 */
import { seeded } from '../core/breach/random';
import type { EngineAudio } from './engineAudio';

export const HOWL = {
	/** Level beside the hole; it falls off as the shutter's slam does (core/audio/raidShutter slamFalloff). */
	gain: 0.34,
	/** Seconds to swell in. */
	swellS: 0.35,
	/** Seconds the cut takes: just long enough not to click. */
	cutS: 0.02,
	/** The noise loop's length, seconds. */
	loopS: 3,
	/** The bands: centre (Hz), sharpness, share of the level, and how far (Hz) and how fast (Hz) the centre wanders. */
	bands: [
		{ type: 'bandpass', hz: 430, q: 7, gain: 1.5, wander: 130, rate: 0.43 },
		{ type: 'bandpass', hz: 910, q: 11, gain: 0.8, wander: 240, rate: 0.71 },
		{ type: 'lowpass', hz: 240, q: 0.7, gain: 0.7, wander: 60, rate: 0.29 }
	]
} as const;

export interface AirRushAudio {
	/** Every frame: how loud the rush is heard (0..1 of full; 0 cuts it) and to which side. */
	frame(level: number, pan: number): void;
}

interface Voice {
	readonly ctx: AudioContext;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
	readonly sources: readonly AudioScheduledSourceNode[];
	readonly nodes: readonly AudioNode[];
}

function noise(ctx: AudioContext): AudioBuffer {
	const buffer = ctx.createBuffer(1, Math.round(HOWL.loopS * ctx.sampleRate), ctx.sampleRate);
	const out = buffer.getChannelData(0);
	const rnd = seeded(2583);
	for (let i = 0; i < out.length; i++) out[i] = rnd() * 2 - 1;
	return buffer;
}

export function createAirRushAudio(engine: Pick<EngineAudio, 'bus'>): AirRushAudio {
	let voice: Voice | null = null;

	function start(ctx: AudioContext, out: AudioNode): Voice {
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, ctx.currentTime);
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		(pan ? gain.connect(pan) : gain).connect(out);
		const source = ctx.createBufferSource();
		source.buffer = noise(ctx);
		source.loop = true;
		const sources: AudioScheduledSourceNode[] = [source];
		const nodes: AudioNode[] = [gain, ...(pan ? [pan] : [])];
		for (const b of HOWL.bands) {
			const filter = ctx.createBiquadFilter();
			filter.type = b.type;
			filter.frequency.value = b.hz;
			filter.Q.value = b.q;
			const level = ctx.createGain();
			level.gain.value = b.gain;
			source.connect(filter).connect(level).connect(gain);
			const lfo = ctx.createOscillator();
			lfo.frequency.value = b.rate;
			const depth = ctx.createGain();
			depth.gain.value = b.wander;
			lfo.connect(depth).connect(filter.frequency);
			sources.push(lfo);
			nodes.push(filter, level, depth);
		}
		for (const s of sources) s.start();
		return { ctx, gain, pan, sources, nodes };
	}

	function cut(v: Voice) {
		const t = v.ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setTargetAtTime(0, t, HOWL.cutS / 4);
		v.sources[0]!.onended = () => {
			for (const n of [...v.sources, ...v.nodes]) n.disconnect();
		};
		for (const s of v.sources) s.stop(t + HOWL.cutS * 2);
	}

	return {
		frame(level, pan) {
			const bus = level > 0 ? engine.bus() : null;
			if (voice && voice.ctx !== bus?.ctx) {
				cut(voice);
				voice = null;
			}
			if (!bus) return;
			voice ??= start(bus.ctx, bus.outside ?? bus.out);
			const t = bus.ctx.currentTime;
			voice.gain.gain.setTargetAtTime(HOWL.gain * Math.min(1, level), t, HOWL.swellS / 3);
			voice.pan?.pan.setTargetAtTime(pan, t, 0.05);
		}
	};
}
