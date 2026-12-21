/**
 * Procedural Web Audio synth for GU-11 55 mm brass casings (#2226): a
 * bandpass-filtered metallic ping per casing strike (#2310, core/gun/casings),
 * capped at CASINGS.voices, routed through the engine bus so mute, hidden-tab
 * suspend, and MIA hush cover it.
 */
import {
	CASINGS,
	casingClink,
	type CasingCascade,
	type CasingSurface
} from '../core/audio/casings';
import type { CasingStrike } from '../core/gun/casings';
import type { EngineAudio } from './engineAudio';

const BOUNCE_OFFSETS_S = [0, 0.055, 0.095] as const;
const BOUNCE_LEVELS = [1, 0.52, 0.24] as const;

/**
 * Plays one casing cascade into `out` at `at` (context seconds); returns its
 * total duration in seconds and disconnects all nodes cleanly on `onended`.
 */
export function playCasingCascade(
	ctx: BaseAudioContext,
	out: AudioNode,
	at: number,
	cascade: CasingCascade
): number {
	if (!cascade.pings.length || cascade.gain <= 0) return 0;

	const voices: AudioScheduledSourceNode[] = [];
	const nodes: AudioNode[] = [];
	let last: AudioScheduledSourceNode | null = null;
	let lastStop = at;

	const trackStop = (osc: AudioScheduledSourceNode, when: number) => {
		osc.stop(when);
		if (when >= lastStop) {
			lastStop = when;
			last = osc;
		}
	};

	for (const ping of cascade.pings) {
		const filter = ctx.createBiquadFilter();
		filter.type = 'bandpass';
		filter.frequency.value = ping.freqHz * (0.95 + ping.brightness * 0.25);
		filter.Q.value = 2.0 + ping.brightness * 2.8;
		filter.connect(out);
		nodes.push(filter);

		const hits = Math.min(BOUNCE_OFFSETS_S.length, 1 + Math.max(0, ping.bounces));
		for (let b = 0; b < hits; b++) {
			const t0 = at + ping.delayS + BOUNCE_OFFSETS_S[b]!;
			const level = Math.max(0.001, cascade.gain * ping.gain * BOUNCE_LEVELS[b]!);
			const decayS = (0.048 + ping.brightness * 0.028) * (1 - b * 0.18);

			const env = ctx.createGain();
			env.gain.value = 0;
			env.gain.setValueAtTime(0, t0);
			env.gain.linearRampToValueAtTime(level, t0 + 0.0025);
			env.gain.exponentialRampToValueAtTime(0.0005, t0 + decayS);
			env.connect(filter);
			nodes.push(env);

			// Two inharmonic metallic partials (fundamental + ~2.38x overtone) for heavy 55 mm brass.
			const f0 = ping.freqHz * (1 + b * 0.04);
			for (const [type, mult] of [
				['triangle', 1],
				['sine', 2.38]
			] as const) {
				const osc = ctx.createOscillator();
				osc.type = type;
				osc.frequency.value = f0 * mult;
				osc.frequency.setValueAtTime(f0 * mult, t0);
				osc.connect(env);
				voices.push(osc);
				osc.start(t0);
				trackStop(osc, t0 + decayS + 0.01);
			}
		}
	}

	const tidy = last as AudioScheduledSourceNode | null;
	if (tidy) {
		tidy.onended = () => {
			for (const v of voices) v.disconnect();
			for (const n of nodes) n.disconnect();
		};
	}
	return Math.max(0, lastStop - at);
}

export interface CasingsAudio {
	/** Casings struck the floor this frame on `surface`, `heightM` below the pod. */
	strikes(strikes: readonly CasingStrike[], surface: CasingSurface, heightM: number): void;
}

/**
 * Creates the GU-11 brass casing audio controller on `engine`'s bus: one ping
 * per strike, timed to it, past the voice cap dropped.
 */
export function createCasingsAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ lowPower, random = Math.random }: { lowPower: boolean; random?: () => number }
): CasingsAudio {
	const maxVoices = lowPower ? CASINGS.voices.lowPower : CASINGS.voices.desktop;
	let activeUntil: number[] = [];

	return {
		strikes(strikes, surface, heightM) {
			if (!strikes.length) return;
			const bus = engine.bus();
			if (!bus) return;
			const nowS = bus.ctx.currentTime;
			activeUntil = activeUntil.filter((endS) => endS > nowS);
			const out = bus.outside ?? bus.out;
			for (const strike of strikes) {
				if (activeUntil.length >= maxVoices) return;
				const play = casingClink(strike, surface, heightM, random);
				if (!play) continue;
				const durS = playCasingCascade(bus.ctx, out, nowS, play);
				if (durS > 0) activeUntil.push(nowS + durS);
			}
		}
	};
}
