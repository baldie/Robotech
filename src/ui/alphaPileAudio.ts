/**
 * The Alpha Fighter's pile and its better parts, heard (#4368): a canister set down on the
 * bench or taken off it, a part bolted on, and the low thump under each round of better
 * guns. Made here out of tones: there is nothing to fetch. Scrap paid is a salvage's own
 * sounds (./scrapAudio).
 *
 * Played on the engine's bus, so Sound mute, the hidden tab and MIA's hush cover it.
 * Every level is a guess (taste:audio), not yet heard by David.
 */
import { alarmVoice } from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import type { HangarTold } from '../core/earth/alphaHangar';
import { CELLS } from '../core/earth/cells';
import type { EngineAudio } from './engineAudio';

/** Each knock: a tone that drops (Hz), how long (s) and how loud. */
const KNOCKS = {
	clink: { wave: 'triangle', from: 1480, to: 1180, lasts: 0.13, gain: 0.1 },
	bolt: { wave: 'triangle', from: 300, to: 90, lasts: 0.3, gain: 0.3 },
	thump: { wave: 'sine', from: 120, to: 48, lasts: 0.07, gain: 0.16 }
} as const;
type Knock = keyof typeof KNOCKS;
/** One canister after another, this far apart (s), and no more than this many heard. */
const CLINKS = { apart: 0.11, most: 3 } as const;
/** A part going on: when each bolt does (s). */
const BOLTS = [0, 0.16, 0.42] as const;

export interface AlphaPileAudio {
	play(told: HangarTold, ear: Ear | null): void;
	/** `rounds` from guns of `level`, in the pilot's own ears. */
	fire(rounds: number, level: number): void;
}

export function createAlphaPileAudio(engine: Pick<EngineAudio, 'bus'>): AlphaPileAudio {
	function knock(ctx: AudioContext, to: AudioNode, what: Knock, after: number, loud = 1) {
		const { wave, from, to: end, lasts, gain } = KNOCKS[what];
		const t = ctx.currentTime + after;
		const level = ctx.createGain();
		level.gain.setValueAtTime(gain * loud, t);
		level.gain.linearRampToValueAtTime(0, t + lasts);
		const tone = ctx.createOscillator();
		tone.type = wave;
		tone.frequency.setValueAtTime(from, t);
		tone.frequency.exponentialRampToValueAtTime(end, t + lasts);
		tone.connect(level).connect(to);
		tone.start(t);
		tone.stop(t + lasts);
		tone.onended = () => [tone, level].forEach((n) => n.disconnect());
	}
	return {
		play({ at, stored, took, fitted }, ear) {
			if (!stored && !took && !fitted) return;
			const voice = alarmVoice(at, ear);
			const bus = voice.gain > 0.001 ? engine.bus() : null;
			if (!bus) return;
			const { ctx, out } = bus;
			const many = took ? 1 : Math.min(CLINKS.most, Math.ceil((stored ?? 0) / CELLS.cell));
			for (let k = 0; k < many; k++) knock(ctx, out, 'clink', k * CLINKS.apart, voice.gain);
			if (fitted) for (const after of BOLTS) knock(ctx, out, 'bolt', after, voice.gain);
		},
		fire(rounds, level) {
			const bus = rounds > 0 && level > 0 ? engine.bus() : null;
			if (bus) knock(bus.ctx, bus.out, 'thump', 0, level);
		}
	};
}
