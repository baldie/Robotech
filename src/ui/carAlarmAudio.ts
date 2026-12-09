// Car alarms (#430), heard: each sounding alarm is a looped voice on the
// engine's bus (so the Sound mute and the hidden-tab suspend cover it), its
// level and pan following the camera every frame; a finished car's loop stops
// and its bleat plays where it stood. core/audio/carAlarm decides what sounds
// and makes the sound; this keeps the voices.
import {
	alarmChoke,
	alarmCycle,
	alarmGain,
	alarmVoice,
	type AlarmLook,
	type Sounding
} from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import type { EngineAudio } from './engineAudio';

/** Seconds a let-go alarm fades over: one running out or stolen trails off, never clicks. */
const FADE_S = 0.25;
/** Seconds a finished one's loop is cut over, under its bleat. */
const CUT_S = 0.015;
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

export function createCarAlarmAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ look }: { look: AlarmLook }
): CarAlarmAudio {
	const level = alarmGain(look);
	const voices = new Map<unknown, Voice>();
	let made: AudioContext | null = null;
	let cycle: AudioBuffer | null = null;
	let choke: AudioBuffer | null = null;

	function buffer(ctx: AudioContext, samples: Float32Array): AudioBuffer {
		const b = ctx.createBuffer(1, samples.length, ctx.sampleRate);
		b.getChannelData(0).set(samples);
		return b;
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

	function letGo(ctx: AudioContext, v: Voice, over: number) {
		const t = ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setValueAtTime(v.gain.gain.value, t);
		v.gain.gain.linearRampToValueAtTime(0, t + over);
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
			const { ctx, out } = bus;
			if (made !== ctx) {
				made = ctx;
				voices.clear();
				cycle = buffer(ctx, alarmCycle(look, ctx.sampleRate));
				choke = buffer(ctx, alarmChoke(ctx.sampleRate));
			}
			// A suspended context (a hidden tab) changes nothing; it picks up where it was.
			if (ctx.state !== 'running') return;
			const wanted = new Set(live ? sounding.map((s) => s.key) : []);
			const finished = new Set(choked.map((s) => s.key));
			for (const [key, v] of voices) {
				if (wanted.has(key)) continue;
				voices.delete(key);
				letGo(ctx, v, finished.has(key) ? CUT_S : FADE_S);
			}
			// The bleat, where the finished car stands.
			if (live && choke)
				for (const s of choked) {
					const heard = alarmVoice(s.at, ear);
					if (heard.gain <= 0) continue;
					const source = ctx.createBufferSource();
					source.buffer = choke;
					const { gain, pan } = chain(ctx, out, level * heard.gain, heard.pan);
					source.connect(gain);
					source.onended = () => {
						source.disconnect();
						gain.disconnect();
						pan?.disconnect();
					};
					source.start();
				}
			if (!live || !cycle) return;
			const t = ctx.currentTime;
			for (const s of sounding) {
				const heard = alarmVoice(s.at, ear);
				const v = voices.get(s.key);
				if (v) {
					v.gain.gain.setTargetAtTime(level * heard.gain, t, FOLLOW_S);
					v.pan?.pan.setTargetAtTime(heard.pan, t, FOLLOW_S);
					continue;
				}
				const source = ctx.createBufferSource();
				source.buffer = cycle;
				source.loop = true;
				const { gain, pan } = chain(ctx, out, level * heard.gain, heard.pan);
				source.connect(gain);
				source.start();
				voices.set(s.key, { source, gain, pan });
			}
		}
	};
}
