// The barrage's siren (#1618): the SDF-1's alarm, looped from where the beacon
// was planted for as long as the warning lasts, on the engine's bus so the
// Sound mute, the hidden-tab suspend and the MIA hush cover it. core/audio/barrage
// says how loud and from which side; the pick (`?barragewarn=alarm|wail`) says
// how fast it plays. Render only: it reacts to the step's `BarrageView`.
import alarmOgg from '../../assets/audio/sfx/sdf1_alarm.ogg?url';
import alarmAac from '../../assets/audio/sfx/sdf1_alarm.m4a?url';
import { SIREN_RATE, sirenVoice } from '../core/audio/barrage';
import type { Ear } from '../core/audio/intruder';
import type { BarrageView, BarrageWarnPick } from '../core/beacon/barrage';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari. */
export const SIREN_URLS = { sdf1_alarm: { ogg: alarmOgg, aac: alarmAac } } as const;

/** Seconds it fades out over when the warning ends: the first shell is on its way. */
const FADE_S = 0.6;
/** The time constant its level and pan follow the camera with. */
const FOLLOW_S = 0.08;

export interface BarrageSiren {
	/** Each frame: the last step's barrage (sounds while it warns) and the ear. */
	frame(view: BarrageView | null, ear: Ear | null): void;
	/** Whether a voice sounds now (for the checks). */
	readonly playing: boolean;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createBarrageSiren(
	engine: Pick<EngineAudio, 'bus'>,
	pick: Exclude<BarrageWarnPick, 'off'>
): BarrageSiren {
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	let voice: Voice | null = null;

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = SIREN_URLS.sdf1_alarm;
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
			.catch((error: unknown) => console.warn('Barrage siren unavailable:', error));
	}

	function start(ctx: AudioContext, out: AudioNode) {
		if (!buffer) return;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.playbackRate.value = SIREN_RATE[pick];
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
		g.linearRampToValueAtTime(0, t + FADE_S);
		voice.source.stop(t + FADE_S + 0.01);
		voice = null;
	}

	return {
		frame(view, ear) {
			const bus = engine.bus();
			if (!bus) return;
			if (!view?.warn) {
				stop(bus.ctx);
				return;
			}
			load(bus.ctx);
			const heard = sirenVoice(view.at, view.radius, ear);
			if (!voice && buffer && heard.gain > 0) start(bus.ctx, bus.out);
			if (!voice) return;
			const t = bus.ctx.currentTime;
			voice.gain.gain.setTargetAtTime(heard.gain, t, FOLLOW_S);
			voice.pan?.pan.setTargetAtTime(heard.pan, t, FOLLOW_S);
		},
		get playing() {
			return !!voice;
		}
	};
}
