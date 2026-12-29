// The targeting beacon's sound (#927): David's beacon loop, looped whole on the
// engine's bus from where the beacon is, so the Sound mute, the hidden-tab
// suspend and the MIA hush cover it. core/audio/beacon says how loud and from
// which side; this fetches and decodes the file and keeps the one voice.
import beaconOgg from '../../assets/audio/sfx/beacon_loop.ogg?url';
import beaconAac from '../../assets/audio/sfx/beacon_loop.m4a?url';
import { BEACON_SOUND, beaconVoice, type BeaconEar } from '../core/audio/beacon';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const BEACON_URLS = { beacon_loop: { ogg: beaconOgg, aac: beaconAac } } as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = BEACON_URLS;

export interface BeaconAudio {
	/**
	 * Each frame: where the beacon sounds from (null: silent), whether it is in
	 * the pilot's hand, and the ear. Starts, follows and stops the loop.
	 */
	frame(at: Vec3 | null, carried: boolean, ear: BeaconEar | null): void;
	/** Whether a voice sounds now (for the checks). */
	readonly playing: boolean;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createBeaconAudio(engine: Pick<EngineAudio, 'bus'>): BeaconAudio {
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	let voice: Voice | null = null;

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = BEACON_URLS.beacon_loop;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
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
			.catch((error: unknown) => console.warn('Beacon sound unavailable:', error));
	}

	function start(ctx: AudioContext, out: AudioNode) {
		if (!buffer) return;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(0, ctx.currentTime);
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		source.connect(gain);
		if (pan) {
			gain.connect(pan);
			pan.connect(out);
		} else gain.connect(out);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			pan?.disconnect();
		};
		source.start();
		voice = { source, gain, pan };
	}

	function stop(ctx: AudioContext) {
		if (!voice) return;
		const t = ctx.currentTime;
		const g = voice.gain.gain;
		g.cancelScheduledValues(t);
		g.setValueAtTime(g.value, t);
		g.linearRampToValueAtTime(0, t + BEACON_SOUND.fadeS);
		voice.source.stop(t + BEACON_SOUND.fadeS + 0.01);
		voice = null;
	}

	return {
		frame(at, carried, ear) {
			const bus = engine.bus();
			if (!bus) return;
			if (!at) {
				stop(bus.ctx);
				return;
			}
			load(bus.ctx);
			const heard = beaconVoice(at, ear, carried);
			if (!voice && buffer && heard.gain > 0) start(bus.ctx, bus.out);
			if (!voice) return;
			const t = bus.ctx.currentTime;
			voice.gain.gain.setTargetAtTime(heard.gain, t, BEACON_SOUND.fadeS / 3);
			voice.pan?.pan.setTargetAtTime(heard.pan, t, BEACON_SOUND.fadeS / 3);
		},
		get playing() {
			return !!voice;
		}
	};
}
