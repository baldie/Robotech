/**
 * The wind of the sandstorm at the edge of the Earth town's world (#2899,
 * core/earth/storm `stormWind`): a low rush with a thin whistle over it, rising
 * as you near it. Synthesised, as the raid hole's howl is (ui/airRushAudio), so
 * nothing is downloaded; on the engine's bus, so Sound mute, the hidden tab and
 * MIA's hush cover it.
 *
 * A placeholder until David hears it (taste:audio): every number a guess.
 */
import { seeded } from '../core/breach/random';
import type { EngineAudio } from './engineAudio';

export const WIND = {
	/** Level in the thick of it. */
	gain: 0.3,
	/** Seconds it takes to follow where you are. */
	glideS: 0.5,
	/** The noise loop's length, seconds. */
	loopS: 5,
	/** The bands: centre (Hz), sharpness, share of the level, and how far (Hz) and how fast (Hz) the centre wanders. */
	bands: [
		{ type: 'lowpass', hz: 300, q: 0.5, gain: 1.5, wander: 130, rate: 0.11 },
		{ type: 'bandpass', hz: 620, q: 5, gain: 0.7, wander: 210, rate: 0.17 }
	]
} as const;

export interface WindAudio {
	/** Every frame: how hard it blows where you are, 0 (silence) to 1. */
	frame(wind: number): void;
}

interface Voice {
	readonly ctx: AudioContext;
	readonly gain: GainNode;
	readonly sources: readonly AudioScheduledSourceNode[];
	readonly nodes: readonly AudioNode[];
}

export function createWindAudio(engine: Pick<EngineAudio, 'bus'>): WindAudio {
	let voice: Voice | null = null;

	function start(ctx: AudioContext, out: AudioNode): Voice {
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, ctx.currentTime);
		gain.connect(out);
		const buffer = ctx.createBuffer(1, Math.round(WIND.loopS * ctx.sampleRate), ctx.sampleRate);
		const data = buffer.getChannelData(0);
		const rnd = seeded(2899);
		for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		const sources: AudioScheduledSourceNode[] = [source];
		const nodes: AudioNode[] = [gain];
		for (const b of WIND.bands) {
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
		return { ctx, gain, sources, nodes };
	}

	function stop(v: Voice) {
		const t = v.ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setTargetAtTime(0, t, WIND.glideS / 3);
		v.sources[0]!.onended = () => {
			for (const n of [...v.sources, ...v.nodes]) n.disconnect();
		};
		for (const s of v.sources) s.stop(t + WIND.glideS * 2);
	}

	return {
		frame(wind) {
			const bus = wind > 0 ? engine.bus() : null;
			if (voice && voice.ctx !== bus?.ctx) {
				stop(voice);
				voice = null;
			}
			if (!bus) return;
			voice ??= start(bus.ctx, bus.outside ?? bus.out);
			voice.gain.gain.setTargetAtTime(
				WIND.gain * Math.min(1, wind),
				bus.ctx.currentTime,
				WIND.glideS / 3
			);
		}
	};
}
