// Minmei's cassette, heard (#450): the song looping from the stereo while it
// plays, on the engine's bus (so the Sound mute and the hidden-tab suspend
// cover it), its level and pan following the camera every frame; it cuts out
// the moment the stereo is destroyed. The song is core/audio/cassetteSong's
// placeholder, rendered once into a buffer the first time it is wanted.
import { renderSong, songVoice, type SongStyle } from '../core/audio/cassetteSong';
import type { Ear } from '../core/audio/intruder';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** Seconds the level and pan follow the camera over. */
const FOLLOW_S = 0.05;
/** Seconds the song takes to cut out when the stereo goes: a snap, not a click. */
const CUT_S = 0.03;

export interface CassetteAudio {
	/** Every frame: where the stereo is, whether it plays now, and the camera. */
	frame(stereo: Vec3, playing: boolean, ear: Ear | null): void;
}

export function createCassetteAudio(
	engine: Pick<EngineAudio, 'bus'>,
	style: SongStyle
): CassetteAudio {
	let made: AudioContext | null = null;
	let buffer: AudioBuffer | null = null;
	let voice: {
		source: AudioBufferSourceNode;
		gain: GainNode;
		pan: StereoPannerNode | null;
	} | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		voice = null;
		const samples = renderSong(ctx.sampleRate, style);
		buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
		buffer.getChannelData(0).set(samples);
	}

	function stop(ctx: AudioContext) {
		if (!voice) return;
		const v = voice;
		voice = null;
		const t = ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setValueAtTime(v.gain.gain.value, t);
		v.gain.gain.linearRampToValueAtTime(0, t + CUT_S);
		v.source.onended = () => {
			v.source.disconnect();
			v.gain.disconnect();
			v.pan?.disconnect();
		};
		v.source.stop(t + CUT_S + 0.01);
	}

	return {
		frame(stereo, playing, ear) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			if (!playing) {
				stop(ctx);
				return;
			}
			load(ctx);
			if (ctx.state !== 'running' || !buffer) return;
			const heard = songVoice(stereo, ear);
			const t = ctx.currentTime;
			if (voice) {
				voice.gain.gain.setTargetAtTime(heard.gain, t, FOLLOW_S);
				voice.pan?.pan.setTargetAtTime(heard.pan, t, FOLLOW_S);
				return;
			}
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.loop = true;
			const gain = ctx.createGain();
			gain.gain.value = heard.gain;
			const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
			source.connect(gain);
			if (pan) {
				pan.pan.value = heard.pan;
				gain.connect(pan);
				pan.connect(out);
			} else gain.connect(out);
			source.start(t);
			voice = { source, gain, pan };
		}
	};
}
