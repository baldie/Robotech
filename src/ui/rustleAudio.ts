/**
 * The Flowers of Life turning toward whoever is near (#3228, render/city
 * flowerView `turning`): a dry whisper of leaves, quieter than a footstep, for
 * as long as they turn. Synthesised, as the storm's wind is (ui/windAudio), so
 * nothing is downloaded; on the engine's bus, so Sound mute, the hidden tab and
 * MIA's hush cover it. The Invid hear none of it.
 *
 * A placeholder until David hears it (taste:audio): every number a guess.
 */
import { seeded } from '../core/breach/random';
import type { EngineAudio } from './engineAudio';

export const RUSTLE = {
	/** Level with every flower turning, beside it. */
	gain: 0.08,
	/** Heard whole within this far (m), and not at all past `gone`. */
	whole: 2.5,
	gone: 16,
	/** Seconds it takes to come up and die away. */
	glideS: 0.3,
	/** The noise loop's length, seconds. */
	loopS: 4,
	/** The bands: centre (Hz), sharpness and share of the level. */
	bands: [
		{ hz: 2300, q: 0.9, gain: 1 },
		{ hz: 5200, q: 1.2, gain: 0.6 }
	],
	/** Leaves brush past one another this many times in a loop, each for about this long (s). */
	brushes: 34,
	brushS: 0.09
} as const;

export interface RustleAudio {
	/** Every frame: how loud it is heard (0..1 of full; 0 lets it go) and to which side. */
	frame(level: number, pan: number): void;
}

/** How much of it reaches an ear `d` m off. */
export function rustleShare(d: number): number {
	const { whole, gone } = RUSTLE;
	return Math.min(1, Math.max(0, (gone - d) / (gone - whole))) ** 2;
}

/** A loop of leaves: noise in many short brushes, over a very little of it all the time. */
function leaves(ctx: AudioContext): AudioBuffer {
	const n = Math.round(RUSTLE.loopS * ctx.sampleRate);
	const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	const rnd = seeded(3228);
	const loud = new Float32Array(n).fill(0.12);
	for (let b = 0; b < RUSTLE.brushes; b++) {
		const long = Math.max(1, Math.round(RUSTLE.brushS * (0.5 + rnd()) * ctx.sampleRate));
		const from = Math.floor(rnd() * n);
		const hard = 0.3 + 0.7 * rnd();
		for (let i = 0; i < long; i++) {
			const at = (from + i) % n;
			loud[at] = Math.min(1, loud[at]! + hard * Math.sin((Math.PI * i) / long) ** 2);
		}
	}
	for (let i = 0; i < n; i++) data[i] = (rnd() * 2 - 1) * loud[i]!;
	return buffer;
}

interface Voice {
	readonly ctx: AudioContext;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
	readonly source: AudioBufferSourceNode;
	readonly nodes: readonly AudioNode[];
}

export function createRustleAudio(engine: Pick<EngineAudio, 'bus'>): RustleAudio {
	let voice: Voice | null = null;
	let made: { readonly ctx: AudioContext; readonly buffer: AudioBuffer } | null = null;

	function start(ctx: AudioContext, out: AudioNode): Voice {
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, ctx.currentTime);
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		(pan ? gain.connect(pan) : gain).connect(out);
		if (made?.ctx !== ctx) made = { ctx, buffer: leaves(ctx) };
		const source = ctx.createBufferSource();
		source.buffer = made.buffer;
		source.loop = true;
		const nodes: AudioNode[] = [gain, ...(pan ? [pan] : [])];
		for (const b of RUSTLE.bands) {
			const filter = ctx.createBiquadFilter();
			filter.type = 'bandpass';
			filter.frequency.value = b.hz;
			filter.Q.value = b.q;
			const level = ctx.createGain();
			level.gain.value = b.gain;
			source.connect(filter).connect(level).connect(gain);
			nodes.push(filter, level);
		}
		source.start();
		return { ctx, gain, pan, source, nodes };
	}

	function stop(v: Voice) {
		const t = v.ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setTargetAtTime(0, t, RUSTLE.glideS / 3);
		v.source.onended = () => {
			for (const n of [v.source, ...v.nodes]) n.disconnect();
		};
		v.source.stop(t + RUSTLE.glideS * 2);
	}

	return {
		frame(level, pan) {
			const bus = level > 0 ? engine.bus() : null;
			if (voice && voice.ctx !== bus?.ctx) {
				stop(voice);
				voice = null;
			}
			if (!bus) return;
			voice ??= start(bus.ctx, bus.outside ?? bus.out);
			const t = bus.ctx.currentTime;
			voice.gain.gain.setTargetAtTime(RUSTLE.gain * Math.min(1, level), t, RUSTLE.glideS / 3);
			voice.pan?.pan.setTargetAtTime(pan, t, 0.05);
		}
	};
}
