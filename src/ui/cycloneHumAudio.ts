// The Cyclone's hum (#2904) and the low noticed hum on foot (#3468):
// core/audio/cycloneHum's, played with oscillators on the engine's bus, so the
// Sound mute, the MIA hush, the tunnel and the hidden-tab suspend cover them.
// No file is fetched. One voice while the Cyclone is ridden (Glass), another,
// lower kin of Glass while somebody on foot is being noticed (`RunStep.noticed`);
// each is made when it is first heard and taken down once silent.
import {
	GLASS,
	HUM,
	NOTICED_HUM,
	STOPPED,
	failStart,
	humMix,
	noticedMix,
	stepSpool,
	type EngineHeard,
	type Hum,
	type HumMix
} from '../core/audio/cycloneHum';
import type { EngineAudio } from './engineAudio';

/** Seconds a setting glides over, as a time constant: a frame or two. */
const TAU = 0.03;
/** A frame longer than this (s) is a stall, not time the engine spent. */
const MOST_S = 0.1;

export interface CycloneHumAudio {
	/** The starter pressed with nothing in the tank. */
	fail(): void;
	/** This sim step's noticed level on foot (`RunStep.noticed ?? 0`, #3468). */
	step(noticed: number): void;
	/**
	 * Every frame: the engine as heard, and optionally a noticed override (0..1;
	 * omitted to follow the last `step()`). Null holds both, silent, where they are: paused.
	 */
	frame(heard: { readonly engine: EngineHeard; readonly noticed?: number } | null): void;
	/** Cuts and releases both voices, the spool and the last `step()`: run ended or reset (#3791). */
	stop(): void;
	/** Which voices sound now, for the checks. */
	readonly sounding: { readonly engine: boolean; readonly noticed: boolean };
}

export interface Voice {
	set(mix: HumMix, share: number): void;
	stop(): void;
}

export type VoiceShape = Pick<Hum, 'partials' | 'q'> & {
	readonly pulse: { readonly wave: OscillatorType };
};

export function voice(
	ctx: BaseAudioContext,
	out: AudioNode,
	first: HumMix,
	hum: VoiceShape = GLASS
): Voice {
	const t0 = ctx.currentTime;
	const oscillators: OscillatorNode[] = [];
	const nodes: AudioNode[] = [];
	const gain = (value: number) => {
		const g = ctx.createGain();
		g.gain.value = value;
		nodes.push(g);
		return g;
	};
	const tone = (wave: OscillatorType, hz: number) => {
		const o = ctx.createOscillator();
		o.type = wave;
		o.frequency.value = hz;
		oscillators.push(o);
		return o;
	};
	const level = gain(0);
	level.connect(out);
	// The pulse takes the level down from full by its depth, and back.
	const beat = gain(1 - first.pulseDepth / 2);
	beat.connect(level);
	const depth = gain(first.pulseDepth / 2);
	depth.connect(beat.gain);
	const pulse = tone(hum.pulse.wave, first.pulseHz);
	pulse.connect(depth);
	const filter = ctx.createBiquadFilter();
	filter.type = 'lowpass';
	filter.Q.value = hum.q;
	filter.frequency.value = first.cutoff;
	filter.connect(beat);
	nodes.push(filter);
	const partials = hum.partials.map((p) => {
		const o = tone(p.wave, first.hz * p.ratio);
		o.detune.value = p.cents ?? 0;
		const g = gain(p.level);
		o.connect(g);
		g.connect(filter);
		return { o, ratio: p.ratio };
	});
	for (const o of oscillators) o.start(t0);

	return {
		set(mix, share) {
			const t = ctx.currentTime;
			const to = (param: AudioParam, value: number) => param.setTargetAtTime(value, t, TAU);
			for (const { o, ratio } of partials) to(o.frequency, mix.hz * ratio);
			to(filter.frequency, mix.cutoff);
			to(pulse.frequency, mix.pulseHz);
			to(depth.gain, mix.pulseDepth / 2);
			to(beat.gain, 1 - mix.pulseDepth / 2);
			to(level.gain, mix.gain * share);
		},
		stop() {
			const t = ctx.currentTime;
			level.gain.setTargetAtTime(0, t, TAU);
			oscillators[0]!.onended = () => {
				for (const n of [...oscillators, ...nodes]) n.disconnect();
			};
			for (const o of oscillators) o.stop(t + TAU * 8);
		}
	};
}

export function createCycloneHumAudio(engine: {
	bus():
		(Pick<NonNullable<ReturnType<EngineAudio['bus']>>, 'out'> & { ctx: BaseAudioContext }) | null;
}): CycloneHumAudio {
	let made: BaseAudioContext | null = null;
	let last = 0;
	let spool = STOPPED;
	/** The engine's speed as last heard: it dies from there. */
	let ridden: EngineHeard | null = null;
	let noticed = 0;
	let noticedTarget = 0;
	let riding: Voice | null = null;
	let watched: Voice | null = null;

	return {
		fail() {
			spool = failStart(spool);
		},
		step(level) {
			noticedTarget = level > 0 ? Math.min(1, level) : 0;
		},
		frame(heard) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			if (made !== ctx) {
				made = ctx;
				last = ctx.currentTime;
				riding = watched = null;
			}
			const dt = Math.min(MOST_S, Math.max(0, ctx.currentTime - last));
			last = ctx.currentTime;
			if (heard) {
				spool = stepSpool(spool, heard.engine.engine, dt);
				if (heard.engine.engine !== 'off') ridden = heard.engine;
				const { in: inS, out: outS } = HUM.noticeS;
				const target = heard.noticed ?? noticedTarget;
				noticed =
					target > noticed
						? Math.min(target, noticed + dt / inS)
						: Math.max(target, noticed - dt / outS);
			}
			const hush = heard ? 1 : 0;
			if (spool.up > 0) {
				const mix = humMix(
					spool.failing ? { speed: 0, boost: 0 } : (ridden ?? { speed: 0, boost: 0 }),
					spool.up
				);
				riding ??= voice(ctx, out, mix, GLASS);
				riding.set(mix, hush);
			} else if (riding) {
				riding.stop();
				riding = null;
			}
			if (noticed > 0) {
				const mix = noticedMix(noticed);
				watched ??= voice(ctx, out, mix, NOTICED_HUM);
				watched.set(mix, hush);
			} else if (watched) {
				watched.stop();
				watched = null;
			}
		},
		stop() {
			spool = STOPPED;
			ridden = null;
			noticed = noticedTarget = 0;
			riding?.stop();
			riding = null;
			watched?.stop();
			watched = null;
		},
		get sounding() {
			return { engine: !!riding, noticed: !!watched };
		}
	};
}
