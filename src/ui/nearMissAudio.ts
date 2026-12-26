// A round cracking past the ear (#3130): core/audio/nearMiss says when, how loud
// and across which ears; this makes the sound, a snap of noise and a short whizz
// falling in pitch, on the engine's bus, so the Sound mute, the MIA hush, the
// tunnel and the hidden-tab suspend cover it. No file is fetched.
import { NEAR_MISS, type CrackVoice } from '../core/audio/nearMiss';
import { seeded } from '../core/breach/random';

const CRACK = {
	/** The snap: everything over this (Hz), gone in this long (s). */
	snapHz: 2200,
	snapS: 0.018,
	/** The whizz: a band falling from one pitch to the other (Hz), its sharpness and level. */
	fromHz: 3800,
	toHz: 900,
	q: 2.5,
	whizz: 1.1,
	/** Seconds to its loudest, as the round is level with the ear, then to a tail that still has its far side in it. */
	peakS: 0.04,
	tailS: 0.11,
	tail: 0.2
} as const;

export interface NearMissAudio {
	/** Plays one; false when nothing can sound, or enough already do. */
	crack(voice: CrackVoice): boolean;
}

export function createNearMissAudio(engine: {
	bus(): { readonly ctx: BaseAudioContext; readonly out: AudioNode } | null;
}): NearMissAudio {
	let made: BaseAudioContext | null = null;
	let noise: AudioBuffer | null = null;
	let sounding = 0;

	function noiseOf(ctx: BaseAudioContext): AudioBuffer {
		const seconds = NEAR_MISS.lengthMs / 1000;
		const buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
		const out = buffer.getChannelData(0);
		const rnd = seeded(3130);
		for (let i = 0; i < out.length; i++) out[i] = rnd() * 2 - 1;
		return buffer;
	}

	return {
		crack(voice) {
			const bus = engine.bus();
			if (!bus) return false;
			const { ctx, out } = bus;
			if (made !== ctx) {
				made = ctx;
				noise = noiseOf(ctx);
				sounding = 0;
			}
			if (sounding >= NEAR_MISS.voices) return false;
			const t = ctx.currentTime;
			const end = t + NEAR_MISS.lengthMs / 1000;

			const level = ctx.createGain();
			level.gain.value = voice.gain;
			const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
			pan?.pan.setValueCurveAtTime(new Float32Array(voice.pans), t, end - t);
			(pan ? level.connect(pan) : level).connect(out);

			const source = ctx.createBufferSource();
			source.buffer = noise;
			const high = ctx.createBiquadFilter();
			high.type = 'highpass';
			high.frequency.value = CRACK.snapHz;
			const snap = ctx.createGain();
			snap.gain.setValueAtTime(voice.snap, t);
			snap.gain.exponentialRampToValueAtTime(0.001, t + CRACK.snapS);
			snap.gain.setValueAtTime(0, t + CRACK.snapS);
			source.connect(high).connect(snap).connect(level);

			const band = ctx.createBiquadFilter();
			band.type = 'bandpass';
			band.Q.value = CRACK.q;
			band.frequency.setValueAtTime(CRACK.fromHz, t);
			band.frequency.exponentialRampToValueAtTime(CRACK.toHz, end);
			const whizz = ctx.createGain();
			whizz.gain.setValueAtTime(0, t);
			whizz.gain.linearRampToValueAtTime(CRACK.whizz, t + CRACK.peakS);
			whizz.gain.exponentialRampToValueAtTime(CRACK.whizz * CRACK.tail, t + CRACK.tailS);
			whizz.gain.linearRampToValueAtTime(0, end);
			source.connect(band).connect(whizz).connect(level);

			sounding++;
			source.onended = () => {
				if (made === ctx) sounding--;
				for (const n of [source, high, snap, band, whizz, level, ...(pan ? [pan] : [])])
					n.disconnect();
			};
			source.start(t);
			source.stop(end);
			return true;
		}
	};
}
