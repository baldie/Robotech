/**
 * The Earth town's wooden doors (#3366): a hollow knock, with a creak of the
 * hinges as one is shoved open. Synthesised, as the raid's howl is
 * (./airRushAudio), so nothing is downloaded; on the engine's bus, so Sound
 * mute, the hidden tab and MIA's hush cover it. How loud is core/audio/swingDoors.
 */
import { alarmVoice } from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import { swingGain } from '../core/audio/swingDoors';
import type { DoorSwing } from '../core/earth/swingDoors';
import { length, sub } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** The knock's two notes (Hz, falling to `to` of it) and how long it rings (s); the creak's rising note, and its wait. */
const KNOCK = { hz: [170, 410], to: 0.6, seconds: 0.16 } as const;
const CREAK = { from: 310, to: 520, seconds: 0.34, share: 0.16, wait: 0.05 } as const;

export interface SwingDoorAudio {
	play(swings: readonly DoorSwing[], ear: Ear | null): void;
}

export function createSwingDoorAudio(engine: Pick<EngineAudio, 'bus'>): SwingDoorAudio {
	/** One note, faded in and out, that lets everything go once it has rung. */
	function note(
		ctx: AudioContext,
		out: AudioNode,
		type: OscillatorType,
		[from, to]: readonly [number, number],
		gain: number,
		[wait, seconds]: readonly [number, number]
	) {
		const t = ctx.currentTime + wait;
		const osc = ctx.createOscillator();
		osc.type = type;
		osc.frequency.setValueAtTime(from, t);
		osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
		const level = ctx.createGain();
		level.gain.setValueAtTime(0, t);
		level.gain.linearRampToValueAtTime(gain, t + 0.006);
		level.gain.exponentialRampToValueAtTime(0.0004, t + seconds);
		osc.connect(level).connect(out);
		osc.start(t);
		osc.stop(t + seconds + 0.02);
		return { osc, level };
	}

	return {
		play(swings, ear) {
			const bus = swings.length && ear ? engine.bus() : null;
			if (!bus || !ear) return;
			// A door's two leaves go together: each kind is heard once a step, at its loudest.
			const loudest = new Map<DoorSwing['kind'], { swing: DoorSwing; gain: number }>();
			for (const swing of swings) {
				const gain = swingGain(swing, length(sub(swing.at, ear.eye)));
				if (gain > (loudest.get(swing.kind)?.gain ?? 0.001))
					loudest.set(swing.kind, { swing, gain });
			}
			const { ctx, out } = bus;
			for (const { swing, gain } of loudest.values()) {
				const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
				if (pan) {
					pan.pan.value = alarmVoice(swing.at, ear).pan;
					pan.connect(out);
				}
				const to = pan ?? out;
				const notes = KNOCK.hz.map((hz, i) =>
					note(ctx, to, 'triangle', [hz, hz * KNOCK.to], gain / (1 + i), [0, KNOCK.seconds])
				);
				if (swing.kind === 'push')
					notes.push(
						note(ctx, to, 'sawtooth', [CREAK.from, CREAK.to], gain * CREAK.share, [
							CREAK.wait,
							CREAK.seconds
						])
					);
				let left = notes.length;
				for (const { osc, level } of notes)
					osc.onended = () => {
						osc.disconnect();
						level.disconnect();
						if (--left === 0) pan?.disconnect();
					};
			}
		}
	};
}
