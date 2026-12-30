// A pod torn from a Flower of Life on Earth (#3459): the wet snap, then the pod
// in the hand, both made in code by core/audio/flowerPod. On the engine's bus,
// so Sound mute, the hidden tab and MIA's hush cover them.
import { FLOWER_POD, nextSnap, podPickup, podSnapTakes } from '../core/audio/flowerPod';
import { SYNTH_RATE } from '../core/audio/invidSynth';
import type { EngineAudio } from './engineAudio';

/** Seconds a sound cut short fades over. */
const CUT_S = 0.03;

export interface FlowerPodAudio {
	/** Makes the sounds once the bus exists, ahead of the first pull. */
	warm(): void;
	/** A pod came away: the snap now, the pod in the hand just after. */
	tear(): void;
	/** Lets go of whatever still sounds or is about to (on a restart). */
	stop(): void;
}

export function createFlowerPodAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ random = Math.random }: { readonly random?: () => number } = {}
): FlowerPodAudio {
	let pcm: { readonly snaps: readonly Float32Array[]; readonly pickup: Float32Array } | null = null;
	let made: {
		readonly ctx: AudioContext;
		readonly snaps: readonly AudioBuffer[];
		readonly pickup: AudioBuffer;
	} | null = null;
	let last = -1;
	const voices = new Set<{
		readonly ctx: AudioContext;
		readonly source: AudioBufferSourceNode;
		readonly gain: GainNode;
	}>();

	function sounds(ctx: AudioContext) {
		if (made?.ctx === ctx) return made;
		pcm ??= { snaps: podSnapTakes(), pickup: podPickup() };
		const buffer = (from: Float32Array) => {
			const b = ctx.createBuffer(1, from.length, SYNTH_RATE);
			b.getChannelData(0).set(from);
			return b;
		};
		return (made = { ctx, snaps: pcm.snaps.map(buffer), pickup: buffer(pcm.pickup) });
	}

	function play(ctx: AudioContext, out: AudioNode, buffer: AudioBuffer, at: number) {
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		const gain = ctx.createGain();
		source.connect(gain);
		gain.connect(out);
		const voice = { ctx, source, gain };
		voices.add(voice);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			voices.delete(voice);
		};
		source.start(at);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) sounds(bus.ctx);
		},
		tear() {
			const bus = engine.bus();
			if (!bus || bus.ctx.state !== 'running') return;
			const { ctx } = bus;
			const out = bus.outside ?? bus.out;
			const { snaps, pickup } = sounds(ctx);
			last = nextSnap(last, random);
			play(ctx, out, snaps[last]!, ctx.currentTime);
			play(ctx, out, pickup, ctx.currentTime + FLOWER_POD.pickup.afterS);
		},
		stop() {
			for (const { ctx, source, gain } of voices) {
				const t = ctx.currentTime;
				gain.gain.setValueAtTime(1, t);
				gain.gain.linearRampToValueAtTime(0, t + CUT_S);
				source.stop(t + CUT_S);
			}
			voices.clear();
		}
	};
}
