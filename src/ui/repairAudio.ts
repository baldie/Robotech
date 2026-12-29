// The repair's sound (#754): David's repair recording, looped on the engine's
// bus while the hold repairs, so the Sound mute, the hidden-tab suspend and the
// MIA hush cover it. core/audio/repair says when and how loud; this fetches
// and decodes the file, and keeps the one voice. Centred: it is the pilot's
// own hands.
import repairOgg from '../../assets/audio/sfx/repair.ogg?url';
import repairAac from '../../assets/audio/sfx/repair.m4a?url';
import { REPAIR_SOUND, repairCue, repairGain, repairOffsetS } from '../core/audio/repair';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const REPAIR_URLS = { repair: { ogg: repairOgg, aac: repairAac } } as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = REPAIR_URLS;

export interface RepairAudio {
	/** Fetches the file once the bus exists: call while a repair is on offer, before the hold. */
	warm(): void;
	/**
	 * Each frame: `filling` whether the hold is repairing now, `heldMs` how far
	 * the hold has got. Starts the loop as it fills and stops it as it stops.
	 */
	frame(filling: boolean, heldMs: number): void;
	/** Whether a voice sounds now (for the checks). */
	readonly playing: boolean;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
}

export function createRepairAudio(engine: Pick<EngineAudio, 'bus'>): RepairAudio {
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	let voice: Voice | null = null;

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = REPAIR_URLS.repair;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		// If the codec canPlayType chose will not decode, the other gets one try.
		return get(vorbis ? ogg : aac).catch((first: unknown) =>
			get(vorbis ? aac : ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffer = null;
		voice = null;
		decode(ctx)
			.then((decoded) => {
				if (made === ctx) buffer = decoded;
			})
			.catch((error: unknown) => console.warn('Repair sound unavailable:', error));
	}

	function start(ctx: AudioContext, out: AudioNode, heldMs: number) {
		if (!buffer) return;
		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(repairGain(), t + REPAIR_SOUND.fadeInS);
		source.connect(gain);
		gain.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
		};
		source.start(t, repairOffsetS(heldMs, buffer.duration));
		voice = { source, gain };
	}

	function stop(ctx: AudioContext) {
		if (!voice) return;
		const t = ctx.currentTime;
		const g = voice.gain.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + REPAIR_SOUND.fadeOutS);
		voice.source.stop(t + REPAIR_SOUND.fadeOutS + 0.01);
		voice = null;
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		frame(filling, heldMs) {
			const bus = engine.bus();
			if (!bus) return;
			load(bus.ctx);
			// Before the file is in, a hold is silent: the cue waits for it.
			const cue = repairCue(!!voice, filling && !!buffer);
			if (cue === 'start') start(bus.ctx, bus.out, heldMs);
			else if (cue === 'stop') stop(bus.ctx);
		},
		get playing() {
			return !!voice;
		}
	};
}
