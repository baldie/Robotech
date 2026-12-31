// David's `earth_battloid_pods` as the Cyclone armour's panels open (#4088), on the engine's
// bus: it is the player's own, so nothing muffles it. core/audio/armourPods says how high and
// how loud; this fetches, decodes and plays. The file is registered with the audio check by
// ./invidMomentAudio, which plays it for the Royal Command Battloid.
import podsOgg from '../../assets/audio/sfx/earth_battloid_pods.ogg?url';
import podsAac from '../../assets/audio/sfx/earth_battloid_pods.m4a?url';
import { ARMOUR_PODS, armourPodsGain } from '../core/audio/armourPods';
import type { EngineAudio } from './engineAudio';

export interface ArmourPodsAudio {
	/** Fetches it once the bus exists, ahead of the first salvo. */
	warm(): void;
	/** The panels open. */
	open(): void;
	/** Cut short: a new run. */
	stop(): void;
}

export function createArmourPodsAudio(engine: Pick<EngineAudio, 'bus'>): ArmourPodsAudio {
	let made: AudioContext | null = null;
	let clip: AudioBuffer | null = null;
	let live: { readonly source: AudioBufferSourceNode; readonly level: GainNode } | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		clip = live = null;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		get(vorbis ? podsOgg : podsAac)
			.catch(() => get(vorbis ? podsAac : podsOgg))
			.then((buffer) => {
				if (made === ctx) clip = buffer;
			})
			.catch((error: unknown) => console.warn('The armour panels sound is unavailable:', error));
	}

	function stop() {
		if (!live || !made) return;
		const { source, level } = live;
		live = null;
		const t = made.currentTime;
		level.gain.cancelScheduledValues(t);
		level.gain.setValueAtTime(level.gain.value, t);
		level.gain.setTargetAtTime(0, t, ARMOUR_PODS.fadeOutS / 3);
		source.stop(t + ARMOUR_PODS.fadeOutS * 2);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		open() {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running' || !clip) return;
			stop();
			const { rate, fadeInS, fadeOutS } = ARMOUR_PODS;
			const t = ctx.currentTime;
			const end = t + clip.duration / rate;
			const source = ctx.createBufferSource();
			source.buffer = clip;
			source.playbackRate.value = rate;
			const level = ctx.createGain();
			const gain = armourPodsGain();
			level.gain.value = 0;
			level.gain.setValueAtTime(0, t);
			level.gain.linearRampToValueAtTime(gain, t + fadeInS);
			level.gain.setValueAtTime(gain, end - fadeOutS);
			level.gain.linearRampToValueAtTime(0, end);
			source.connect(level);
			level.connect(out);
			const voice = { source, level };
			live = voice;
			source.onended = () => {
				source.disconnect();
				level.disconnect();
				if (live === voice) live = null;
			};
			source.start(t);
		},
		stop
	};
}
