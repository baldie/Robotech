/**
 * Synthesised Web Audio driver for the spare Veritech street bay (#451) and
 * U.N. Spacy underground hangar lift (#1258), on by default (#2228, #2477):
 * - heavy metallic latch release on cycle start
 * - continuous low-pass hydraulic motor groan while the deck travels (1-voice cap)
 * - solid mechanical thud when the lift hits its stops
 *
 * Played on `engine.bus` so Sound mute, hidden-tab suspend, and MIA hush cover it.
 * Zero external assets; all one-shot nodes disconnect cleanly on `onended`.
 */
import { alarmVoice } from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import {
	liftDeckGain,
	liftDeckGroanHz,
	stepLiftDeckCue,
	type LiftDeckPhase,
	type LiftDeckSample
} from '../core/audio/liftDeck';
import { length, sub, type Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

const FOLLOW_TAU = 0.06;

export interface LiftDeckAudio {
	frame(sample: LiftDeckSample | null, ear: Ear | null, live?: boolean): void;
	dispose(): void;
}

interface GroanVoice {
	readonly osc: OscillatorNode;
	readonly sub: OscillatorNode;
	readonly filter: BiquadFilterNode;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
}

function makePan(ctx: AudioContext, at: Vec3, ear: Ear | null): StereoPannerNode | null {
	if (typeof ctx.createStereoPanner !== 'function') return null;
	const p = ctx.createStereoPanner();
	p.pan.value = alarmVoice(at, ear).pan;
	return p;
}

function playLatch(ctx: AudioContext, out: AudioNode, at: Vec3, ear: Ear | null, gain: number) {
	if (gain <= 0) return;
	const t = ctx.currentTime;
	const pan = makePan(ctx, at, ear);
	const dest = pan ?? out;
	if (pan) pan.connect(out);

	const clunkGain = ctx.createGain();
	clunkGain.gain.setValueAtTime(0, t);
	clunkGain.gain.linearRampToValueAtTime(gain * 0.9, t + 0.006);
	clunkGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
	clunkGain.connect(dest);

	const clunk = ctx.createOscillator();
	clunk.type = 'triangle';
	clunk.frequency.setValueAtTime(240, t);
	clunk.frequency.exponentialRampToValueAtTime(78, t + 0.12);
	clunk.connect(clunkGain);
	clunk.start(t);
	clunk.stop(t + 0.17);

	const clickGain = ctx.createGain();
	clickGain.gain.setValueAtTime(0, t);
	clickGain.gain.linearRampToValueAtTime(gain * 0.45, t + 0.003);
	clickGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
	clickGain.connect(dest);

	const click = ctx.createOscillator();
	click.type = 'square';
	click.frequency.setValueAtTime(520, t);
	click.frequency.exponentialRampToValueAtTime(190, t + 0.05);
	click.connect(clickGain);
	click.start(t);
	click.stop(t + 0.07);

	clunk.onended = () => {
		clunk.disconnect();
		clunkGain.disconnect();
		click.disconnect();
		clickGain.disconnect();
		pan?.disconnect();
	};
}

function playThud(ctx: AudioContext, out: AudioNode, at: Vec3, ear: Ear | null, gain: number) {
	if (gain <= 0) return;
	const t = ctx.currentTime;
	const pan = makePan(ctx, at, ear);
	const dest = pan ?? out;
	if (pan) pan.connect(out);

	const thudGain = ctx.createGain();
	thudGain.gain.setValueAtTime(0, t);
	thudGain.gain.linearRampToValueAtTime(gain * 1.0, t + 0.008);
	thudGain.gain.exponentialRampToValueAtTime(0.0005, t + 0.32);
	thudGain.connect(dest);

	const thud = ctx.createOscillator();
	thud.type = 'sine';
	thud.frequency.setValueAtTime(95, t);
	thud.frequency.exponentialRampToValueAtTime(34, t + 0.24);
	thud.connect(thudGain);
	thud.start(t);
	thud.stop(t + 0.34);

	thud.onended = () => {
		thud.disconnect();
		thudGain.disconnect();
		pan?.disconnect();
	};
}

export function createLiftDeckAudio(engine: Pick<EngineAudio, 'bus'>): LiftDeckAudio {
	let phase: LiftDeckPhase = 'idle';
	let groan: GroanVoice | null = null;
	let groanCtx: AudioContext | null = null;

	function stopGroan() {
		if (!groan) return;
		const v = groan;
		groan = null;
		const ctx = groanCtx;
		groanCtx = null;
		if (ctx) {
			const t = ctx.currentTime;
			v.gain.gain.cancelScheduledValues(t);
			v.gain.gain.setTargetAtTime(0, t, 0.04);
			const stopAt = t + 0.18;
			v.osc.stop(stopAt);
			v.sub.stop(stopAt);
			v.osc.onended = () => {
				v.osc.disconnect();
				v.sub.disconnect();
				v.filter.disconnect();
				v.gain.disconnect();
				v.pan?.disconnect();
			};
		} else {
			v.osc.disconnect();
			v.sub.disconnect();
			v.filter.disconnect();
			v.gain.disconnect();
			v.pan?.disconnect();
		}
	}

	function ensureGroan(ctx: AudioContext, out: AudioNode, at: Vec3, ear: Ear | null, hz: number) {
		if (groan && groanCtx === ctx) return groan;
		stopGroan();
		const t = ctx.currentTime;
		const filter = ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.frequency.value = 140;
		filter.Q.value = 2.2;

		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);

		const pan = makePan(ctx, at, ear);
		filter.connect(gain);
		(pan ? gain.connect(pan) : gain).connect(out);

		const osc = ctx.createOscillator();
		osc.type = 'sawtooth';
		osc.frequency.setValueAtTime(hz, t);
		osc.connect(filter);

		const sub = ctx.createOscillator();
		sub.type = 'sine';
		sub.frequency.setValueAtTime(hz * 0.5, t);
		sub.connect(filter);

		osc.start(t);
		sub.start(t);

		groan = { osc, sub, filter, gain, pan };
		groanCtx = ctx;
		return groan;
	}

	return {
		frame(sample, ear, live = true) {
			if (!live) {
				stopGroan();
				if (!sample) phase = 'idle';
				return;
			}
			const nextPhase: LiftDeckPhase = sample?.phase ?? 'idle';
			const cue = stepLiftDeckCue(phase, nextPhase);
			phase = cue.phase;

			const bus = engine.bus();
			if (!bus || !sample) {
				stopGroan();
				return;
			}
			const { ctx, out } = bus;
			const d = ear ? length(sub(sample.at, ear.eye)) : 0;
			const g = liftDeckGain(d, sample.reach);

			if (cue.latch) playLatch(ctx, out, sample.at, ear, g);
			if (cue.thud) playThud(ctx, out, sample.at, ear, g);

			if (cue.groan && g > 0) {
				const hz = liftDeckGroanHz(sample.progress);
				const v = ensureGroan(ctx, out, sample.at, ear, hz);
				const t = ctx.currentTime;
				v.osc.frequency.setTargetAtTime(hz, t, FOLLOW_TAU);
				v.sub.frequency.setTargetAtTime(hz * 0.5, t, FOLLOW_TAU);
				v.gain.gain.setTargetAtTime(g * 0.65, t, FOLLOW_TAU);
				v.pan?.pan.setTargetAtTime(alarmVoice(sample.at, ear).pan, t, FOLLOW_TAU);
			} else {
				stopGroan();
			}
		},
		dispose() {
			phase = 'idle';
			stopGroan();
		}
	};
}
