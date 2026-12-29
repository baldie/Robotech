// Car alarms (#430), heard: each sounding alarm is a looped voice of one of
// David's two recordings (his verdict D on #470) on the engine's bus (so the
// Sound mute and the hidden-tab suspend cover it), its level and pan following
// the camera every frame. A finished car's loop chokes: it winds down in pitch
// and level where it stood. core/audio/carAlarm decides what sounds and which
// recording each car has; this fetches and decodes the files and keeps the voices.
import alarm1Ogg from '../../assets/audio/sfx/car_alarm_1.ogg?url';
import alarm1Aac from '../../assets/audio/sfx/car_alarm_1.m4a?url';
import alarm2Ogg from '../../assets/audio/sfx/car_alarm_2.ogg?url';
import alarm2Aac from '../../assets/audio/sfx/car_alarm_2.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
	ALARM_CHOKE,
	alarmClip,
	alarmGain,
	alarmVoice,
	type AlarmClip,
	type Sounding
} from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import type { EngineAudio } from './engineAudio';

/** Each recording's built URLs, both codecs, and where its loop sits (tools/audio/sfx-loops). */
export const ALARM_URLS: Readonly<
	Record<AlarmClip, { ogg: string; aac: string; at: { start: number; end: number } }>
> = {
	car_alarm_1: { ogg: alarm1Ogg, aac: alarm1Aac, at: loops.car_alarm_1 },
	car_alarm_2: { ogg: alarm2Ogg, aac: alarm2Aac, at: loops.car_alarm_2 }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = ALARM_URLS;

/** Seconds a let-go alarm fades over: one running out or stolen trails off, never clicks. */
const FADE_S = 0.25;
/** Seconds the level and pan follow the camera over. */
const FOLLOW_S = 0.05;

export interface CarAlarmAudio {
	/**
	 * Every frame: the alarms sounding, those finished since the last frame, the
	 * camera, and whether they may be heard at all (in the city, the run on).
	 */
	frame(
		sounding: readonly Sounding<unknown>[],
		choked: readonly Sounding<unknown>[],
		ear: Ear | null,
		live: boolean
	): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
}

export function createCarAlarmAudio(engine: Pick<EngineAudio, 'bus'>): CarAlarmAudio {
	const voices = new Map<unknown, Voice>();
	const buffers = new Map<AlarmClip, AudioBuffer>();
	let made: AudioContext | null = null;

	function decode(ctx: AudioContext, urls: { ogg: string; aac: string }): Promise<AudioBuffer> {
		const ogg = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		// If the codec canPlayType chose will not decode, the other gets one try.
		return get(ogg ? urls.ogg : urls.aac).catch((first: unknown) =>
			get(ogg ? urls.aac : urls.ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		voices.clear();
		buffers.clear();
		for (const clip of Object.keys(ALARM_URLS) as AlarmClip[])
			decode(ctx, ALARM_URLS[clip])
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Car alarm ${clip} unavailable:`, error));
	}

	function chain(ctx: AudioContext, out: AudioNode, gain: number, pan: number) {
		const g = ctx.createGain();
		g.gain.value = gain;
		// Every current browser has a StereoPannerNode; without one it plays centred.
		const p = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		if (p) {
			p.pan.value = pan;
			g.connect(p);
			p.connect(out);
		} else g.connect(out);
		return { gain: g, pan: p };
	}

	function letGo(ctx: AudioContext, v: Voice, choke: boolean) {
		const t = ctx.currentTime;
		const over = choke ? ALARM_CHOKE.seconds : FADE_S;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setValueAtTime(v.gain.gain.value, t);
		v.gain.gain.linearRampToValueAtTime(0, t + over);
		if (choke) {
			// The power cut: the siren winds down, its own sound falling in pitch as it dies.
			const rate = v.source.playbackRate;
			rate.cancelScheduledValues(t);
			rate.setValueAtTime(rate.value, t);
			rate.exponentialRampToValueAtTime(ALARM_CHOKE.pitchTo, t + over);
		}
		v.source.onended = () => {
			v.source.disconnect();
			v.gain.disconnect();
			v.pan?.disconnect();
		};
		v.source.stop(t + over + 0.01);
	}

	return {
		frame(sounding, choked, ear, live) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx } = bus;
			// On the street: behind the walls with the pilot indoors (#719).
			const out = bus.outside ?? bus.out;
			load(ctx);
			// A suspended context (a hidden tab) changes nothing; it picks up where it was.
			if (ctx.state !== 'running') return;
			const wanted = new Set(live ? sounding.map((s) => s.key) : []);
			const finished = new Set(choked.map((s) => s.key));
			for (const [key, v] of voices) {
				if (wanted.has(key)) continue;
				voices.delete(key);
				letGo(ctx, v, live && finished.has(key));
			}
			if (!live) return;
			const t = ctx.currentTime;
			for (const s of sounding) {
				const heard = alarmVoice(s.at, ear);
				const clip = alarmClip(s.at);
				const level = alarmGain(clip);
				const v = voices.get(s.key);
				if (v) {
					v.gain.gain.setTargetAtTime(level * heard.gain, t, FOLLOW_S);
					v.pan?.pan.setTargetAtTime(heard.pan, t, FOLLOW_S);
					continue;
				}
				const buffer = buffers.get(clip);
				// Not decoded yet: it starts on a later frame, if it is still sounding.
				if (!buffer) continue;
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				source.loop = true;
				source.loopStart = ALARM_URLS[clip].at.start;
				source.loopEnd = ALARM_URLS[clip].at.end;
				const { gain, pan } = chain(ctx, out, level * heard.gain, heard.pan);
				source.connect(gain);
				source.start(t, ALARM_URLS[clip].at.start);
				voices.set(s.key, { source, gain, pan });
			}
		}
	};
}
