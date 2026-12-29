// Deep sand at the edge of the Earth map (#3463): the Cyclone's wheels bogging
// down (a seamless 5 s churning loop) and boots sinking and dragging through
// deep sand (4 non-repeating takes). Synthesised in code by core/audio/deepSand
// and played on the engine's bus, so the Sound mute, the MIA hush, world cover
// and the hidden-tab suspend cover both. Loaded lazily on Earth only: Macross
// City and space never touch it.
import {
	DEEP_SAND,
	DEEP_SAND_STEP_IDLE,
	deepSandStepPlay,
	deepSandStepTakes,
	deepSandWheelsLoop,
	SYNTH_RATE,
	type DeepSandStepState,
	type DeepSandWheelsVoice
} from '../core/audio/deepSand';
import type { EngineAudio } from './engineAudio';

/** This page's own pilot. */
const HERE = { gain: 1, pan: 0 };

/** Seconds a boot step fades out over at its end, so nothing clicks. */
const TAIL_S = 0.025;

export interface DeepSandAudio {
	/** Builds the buffers ahead of entering deep sand once the bus exists. */
	warm(): void;
	/** Every frame: the wheels churning voice (`deepSandWheelsVoice`), or null for silence. */
	frame(voice: DeepSandWheelsVoice | null): void;
	/** A boot came down in deep sand; `landed` (m/s down) for a landing; `from` for another player; `weight` for Cyclone armour. */
	step(
		landed?: number,
		from?: { readonly gain: number; readonly pan: number },
		weight?: number
	): void;
	/** Whether the wheels loop is currently sounding, for tests and checks. */
	readonly churning: boolean;
}

interface WheelNodes {
	readonly ctx: BaseAudioContext;
	readonly source: AudioBufferSourceNode;
	readonly filter: BiquadFilterNode;
	readonly gain: GainNode;
}

export function createDeepSandAudio(
	engine: {
		bus():
			(Pick<NonNullable<ReturnType<EngineAudio['bus']>>, 'out'> & { ctx: BaseAudioContext }) | null;
	},
	{ random = Math.random }: { readonly random?: () => number } = {}
): DeepSandAudio {
	let made: BaseAudioContext | null = null;
	let wheelBuffer: AudioBuffer | null = null;
	let stepBuffers: readonly AudioBuffer[] | null = null;
	let wheels: WheelNodes | null = null;
	let stepState: DeepSandStepState = DEEP_SAND_STEP_IDLE;

	/** Reuses the deterministic PCM across AudioContext rebuilds. */
	let wheelPcm: Float32Array | null = null;
	let stepPcms: readonly Float32Array[] | null = null;

	function toBuffer(ctx: BaseAudioContext, pcm: Float32Array): AudioBuffer {
		const buf = ctx.createBuffer(1, pcm.length, SYNTH_RATE);
		buf.getChannelData(0).set(pcm);
		return buf;
	}

	function ensureContext(ctx: BaseAudioContext) {
		if (made === ctx) return;
		if (wheels) {
			stopWheels(wheels);
			wheels = null;
		}
		made = ctx;
		wheelBuffer = null;
		stepBuffers = null;
	}

	function wheelsBuf(ctx: BaseAudioContext): AudioBuffer {
		ensureContext(ctx);
		if (!wheelBuffer) {
			wheelPcm ??= deepSandWheelsLoop();
			wheelBuffer = toBuffer(ctx, wheelPcm);
		}
		return wheelBuffer;
	}

	function stepBufs(ctx: BaseAudioContext): readonly AudioBuffer[] {
		ensureContext(ctx);
		if (!stepBuffers) {
			stepPcms ??= deepSandStepTakes();
			stepBuffers = stepPcms.map((pcm) => toBuffer(ctx, pcm));
		}
		return stepBuffers;
	}

	function stopWheels(v: WheelNodes) {
		const t = v.ctx.currentTime;
		const fade = DEEP_SAND.wheels.glideS;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setTargetAtTime(0, t, fade / 3);
		v.source.onended = () => {
			v.source.disconnect();
			v.filter.disconnect();
			v.gain.disconnect();
		};
		v.source.stop(t + fade * 2.5);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (!bus) return;
			wheelsBuf(bus.ctx);
			stepBufs(bus.ctx);
		},
		frame(voice) {
			const bus = voice ? engine.bus() : null;
			if (wheels && wheels.ctx !== bus?.ctx) {
				stopWheels(wheels);
				wheels = null;
			}
			if (!bus || !voice) return;
			const { ctx, out } = bus;
			const t = ctx.currentTime;
			const tau = DEEP_SAND.wheels.glideS / 3;
			if (!wheels) {
				const source = ctx.createBufferSource();
				source.buffer = wheelsBuf(ctx);
				source.loop = true;
				source.playbackRate.setValueAtTime(voice.rate, t);
				const filter = ctx.createBiquadFilter();
				filter.type = 'lowpass';
				filter.Q.value = 0.7;
				filter.frequency.setValueAtTime(voice.cutoffHz, t);
				const gain = ctx.createGain();
				gain.gain.setValueAtTime(0, t);
				source.connect(filter);
				filter.connect(gain);
				gain.connect(out);
				source.start(t);
				wheels = { ctx, source, filter, gain };
			}
			wheels.gain.gain.setTargetAtTime(voice.gain, t, tau);
			wheels.source.playbackRate.setTargetAtTime(voice.rate, t, tau);
			wheels.filter.frequency.setTargetAtTime(voice.cutoffHz, t, tau);
		},
		step(landed, from = HERE, weight = 1) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			const bufs = stepBufs(ctx);
			if (ctx.state !== 'running') return;
			const next = deepSandStepPlay(stepState, random, landed, weight);
			stepState = next.state;
			const buffer = bufs[next.play.take];
			if (!buffer) return;
			const t = ctx.currentTime;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.playbackRate.value = next.play.rate;
			const gain = ctx.createGain();
			const level = next.play.gain * from.gain;
			const ring = DEEP_SAND.step.seconds / next.play.rate;
			gain.gain.setValueAtTime(level, t);
			gain.gain.setValueAtTime(level, t + Math.max(0, ring - TAIL_S));
			gain.gain.linearRampToValueAtTime(0, t + ring);
			source.connect(gain);
			const pan =
				from.pan && typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
			if (pan) {
				pan.pan.value = from.pan;
				gain.connect(pan);
				pan.connect(out);
			} else gain.connect(out);
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
				if (pan) pan.disconnect();
			};
			source.start(t);
		},
		get churning() {
			return !!wheels;
		}
	};
}
