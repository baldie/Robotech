// Earth's spare garage door and Lunk's truck tailgate (#3460): David's own
// recordings played on the engine's bus (covered by Sound mute, hidden-tab
// suspend and MIA hush). core/audio/earthDoors holds the levels and falloff;
// this fetches, decodes, pans toward each door/tailgate, updates distance and
// pan live as the camera turns or moves, and cuts cleanly on reversals/restarts.
import garageOgg from '../../assets/audio/sfx/earth_garage_door.ogg?url';
import garageAac from '../../assets/audio/sfx/earth_garage_door.m4a?url';
import downOgg from '../../assets/audio/sfx/earth_tailgate_down.ogg?url';
import downAac from '../../assets/audio/sfx/earth_tailgate_down.m4a?url';
import upOgg from '../../assets/audio/sfx/earth_tailgate_up.ogg?url';
import upAac from '../../assets/audio/sfx/earth_tailgate_up.m4a?url';
import { alarmVoice } from '../core/audio/carAlarm';
import {
	GARAGE_DOOR_SOUND,
	TAILGATE_SOUND,
	garageDoorGain,
	tailgateClip,
	tailgateGain,
	type EarthDoorClip
} from '../core/audio/earthDoors';
import type { Ear } from '../core/audio/intruder';
import type { TailgateEvent } from '../core/earth/truckStep';
import { length, sub, type Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const EARTH_DOOR_URLS: Readonly<
	Record<EarthDoorClip, { readonly ogg: string; readonly aac: string }>
> = {
	earth_garage_door: { ogg: garageOgg, aac: garageAac },
	earth_tailgate_down: { ogg: downOgg, aac: downAac },
	earth_tailgate_up: { ogg: upOgg, aac: upAac }
};

/** The audio check's list of these files (#3721, ui/lazySfxFiles). */
export const lazySfx = EARTH_DOOR_URLS;

/** Smoothing time constant for live pan and distance updates (s). */
const FOLLOW_TAU = 0.05;
/** Seconds a cue waits for its buffer to finish decoding before giving up. */
const LATE_S = 0.5;
/** Below this delay (s), a pending play starts from 0 so its attack stays whole. */
const LATE_SNAP_S = 0.03;

export interface EarthDoorAudio {
	/** Fetches the clips once the bus exists, ahead of the first garage or truck event. */
	warm(): void;
	/** A spare's garage door began rolling up at `at`. */
	garage(at: Vec3, ear: Ear | null): void;
	/** Lunk's truck tailgate began dropping or closing. */
	tailgate(event: TailgateEvent, ear: Ear | null): void;
	/** Updates live distance gain and stereo pan of any ringing voices, and flushes decoded cues. */
	frame(ear: Ear | null): void;
	/** Fades out all active voices and drops pending cues (e.g. on run restart). */
	stop(): void;
}

interface Voice {
	readonly key: string;
	readonly at: Vec3;
	readonly gainOf: (distance: number) => number;
	readonly fadeOutS: number;
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly level: GainNode;
	readonly pan: StereoPannerNode | null;
}

interface Pending {
	readonly key: string;
	readonly clip: EarthDoorClip;
	readonly at: Vec3;
	readonly gainOf: (distance: number) => number;
	readonly fadeInS: number;
	readonly fadeOutS: number;
	readonly queuedAt: number;
}

export function createEarthDoorAudio(engine: Pick<EngineAudio, 'bus'>): EarthDoorAudio {
	const buffers = new Map<EarthDoorClip, AudioBuffer>();
	const voices = new Map<string, Voice>();
	const pending = new Map<string, Pending>();
	let made: AudioContext | null = null;
	let lastEar: Ear | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		voices.clear();
		pending.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(EARTH_DOOR_URLS) as EarthDoorClip[]) {
			const u = EARTH_DOOR_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made !== ctx) return;
					buffers.set(clip, buffer);
					flush(lastEar);
				})
				.catch((error: unknown) => console.warn(`Earth door sound ${clip} unavailable:`, error));
		}
	}

	function fadeVoice(v: Voice, ctx: AudioContext) {
		const t = ctx.currentTime;
		const param = v.env.gain;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.setTargetAtTime(0, t, v.fadeOutS / 3);
		v.source.stop(t + v.fadeOutS * 2);
	}

	function cutKey(key: string, ctx: AudioContext | null) {
		pending.delete(key);
		const existing = voices.get(key);
		if (!existing) return;
		voices.delete(key);
		if (ctx) fadeVoice(existing, ctx);
	}

	function startVoice(
		ctx: AudioContext,
		out: AudioNode,
		spec: Omit<Pending, 'queuedAt'>,
		buffer: AudioBuffer,
		ear: Ear | null,
		late = 0
	) {
		const offset = late >= LATE_SNAP_S ? late : 0;
		const remaining = buffer.duration - offset;
		if (remaining <= 0.02) return;
		const d = ear ? length(sub(spec.at, ear.eye)) : 0;
		const g = spec.gainOf(d);
		if (g <= 0) return;

		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;

		const env = ctx.createGain();
		const fadeIn = Math.min(spec.fadeInS, remaining * 0.25);
		const fadeOut = Math.min(spec.fadeOutS, remaining * 0.5);
		const end = t + remaining;
		env.gain.value = 0;
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(1, t + fadeIn);
		env.gain.setValueAtTime(1, Math.max(t + fadeIn, end - fadeOut));
		env.gain.linearRampToValueAtTime(0, end);

		const level = ctx.createGain();
		level.gain.value = g;

		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		if (pan) pan.pan.value = alarmVoice(spec.at, ear).pan;

		source.connect(env);
		env.connect(level);
		(pan ? level.connect(pan) : level).connect(out);

		const voice: Voice = {
			key: spec.key,
			at: spec.at,
			gainOf: spec.gainOf,
			fadeOutS: spec.fadeOutS,
			source,
			env,
			level,
			pan
		};
		voices.set(spec.key, voice);
		source.onended = () => {
			source.disconnect();
			env.disconnect();
			level.disconnect();
			pan?.disconnect();
			if (voices.get(spec.key) === voice) voices.delete(spec.key);
		};
		source.start(t, offset);
	}

	function trigger(spec: Omit<Pending, 'queuedAt'>, ear: Ear | null) {
		lastEar = ear;
		const bus = engine.bus();
		if (!bus) return;
		const { ctx, out } = bus;
		load(ctx);
		cutKey(spec.key, ctx);
		if (ctx.state !== 'running') return;
		const buffer = buffers.get(spec.clip);
		if (!buffer) {
			pending.set(spec.key, { ...spec, queuedAt: ctx.currentTime });
			return;
		}
		startVoice(ctx, out, spec, buffer, ear);
	}

	function flush(ear: Ear | null) {
		if (!pending.size) return;
		const bus = engine.bus();
		if (!bus || bus.ctx !== made || bus.ctx.state !== 'running') return;
		const { ctx, out } = bus;
		for (const [key, item] of [...pending.entries()]) {
			const late = ctx.currentTime - item.queuedAt;
			if (late > LATE_S) {
				pending.delete(key);
				continue;
			}
			const buffer = buffers.get(item.clip);
			if (!buffer) continue;
			pending.delete(key);
			startVoice(ctx, out, item, buffer, ear, Math.max(0, late));
		}
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		garage(at, ear) {
			trigger(
				{
					key: 'garage',
					clip: 'earth_garage_door',
					at,
					gainOf: garageDoorGain,
					fadeInS: GARAGE_DOOR_SOUND.fadeInS,
					fadeOutS: GARAGE_DOOR_SOUND.fadeOutS
				},
				ear
			);
		},
		tailgate(event, ear) {
			const { kind } = event;
			trigger(
				{
					key: `tailgate:${event.truck}`,
					clip: tailgateClip(kind),
					at: event.at,
					gainOf: (d) => tailgateGain(kind, d),
					fadeInS: TAILGATE_SOUND.fadeInS,
					fadeOutS: TAILGATE_SOUND.fadeOutS
				},
				ear
			);
		},
		frame(ear) {
			lastEar = ear;
			const bus = engine.bus();
			if (!bus || bus.ctx !== made) return;
			flush(ear);
			const t = bus.ctx.currentTime;
			for (const v of voices.values()) {
				const d = ear ? length(sub(v.at, ear.eye)) : 0;
				v.level.gain.setTargetAtTime(v.gainOf(d), t, FOLLOW_TAU);
				v.pan?.pan.setTargetAtTime(alarmVoice(v.at, ear).pan, t, FOLLOW_TAU);
			}
		},
		stop() {
			pending.clear();
			const ctx = made;
			for (const v of voices.values()) if (ctx) fadeVoice(v, ctx);
			voices.clear();
		}
	};
}
