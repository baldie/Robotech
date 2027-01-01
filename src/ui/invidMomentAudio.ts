// David's first six Invid sounds on Earth (#3956), placed where each Invid is and
// followed as the ear or the Invid moves. core/audio/invidMoments says who is
// heard, how loud and from which side; this fetches, decodes and plays, on the
// bus the world outside plays into, so walls dull them as they did the stand-ins.
import bigDownOgg from '../../assets/audio/sfx/earth_invid_big_down.ogg?url';
import bigDownAac from '../../assets/audio/sfx/earth_invid_big_down.m4a?url';
import burst1Ogg from '../../assets/audio/sfx/earth_trooper_burst_1.ogg?url';
import burst1Aac from '../../assets/audio/sfx/earth_trooper_burst_1.m4a?url';
import burst2Ogg from '../../assets/audio/sfx/earth_trooper_burst_2.ogg?url';
import burst2Aac from '../../assets/audio/sfx/earth_trooper_burst_2.m4a?url';
import digOgg from '../../assets/audio/sfx/earth_trooper_dig_loop.ogg?url';
import digAac from '../../assets/audio/sfx/earth_trooper_dig_loop.m4a?url';
import engineOgg from '../../assets/audio/sfx/earth_battloid_engine_loop.ogg?url';
import engineAac from '../../assets/audio/sfx/earth_battloid_engine_loop.m4a?url';
import podsOgg from '../../assets/audio/sfx/earth_battloid_pods.ogg?url';
import podsAac from '../../assets/audio/sfx/earth_battloid_pods.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import { admitVoice } from '../core/audio/foes';
import type { Ear } from '../core/audio/intruder';
import {
	INVID_MOMENTS,
	loopVoices,
	momentCarries,
	momentLevel,
	momentPan,
	podsOpen,
	type InvidLoopMoment,
	type InvidLoopVoice,
	type InvidMoment,
	type InvidMomentClip,
	type InvidOnceMoment
} from '../core/audio/invidMoments';
import type { Scout } from '../core/earth/scout';
import type { Vec3 } from '../core/math';
import type { RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const INVID_MOMENT_URLS: Readonly<
	Record<InvidMomentClip, { readonly ogg: string; readonly aac: string }>
> = {
	earth_battloid_engine_loop: { ogg: engineOgg, aac: engineAac },
	earth_trooper_dig_loop: { ogg: digOgg, aac: digAac },
	earth_battloid_pods: { ogg: podsOgg, aac: podsAac },
	earth_invid_big_down: { ogg: bigDownOgg, aac: bigDownAac },
	earth_trooper_burst_1: { ogg: burst1Ogg, aac: burst1Aac },
	earth_trooper_burst_2: { ogg: burst2Ogg, aac: burst2Aac }
};

/** The audio check's list of these files (#3721, ui/lazySfxFiles). */
export const lazySfx = INVID_MOMENT_URLS;

const POINTS: Readonly<Record<InvidLoopMoment, { readonly start: number; readonly end: number }>> =
	{
		engine: loops.earth_battloid_engine_loop,
		dig: loops.earth_trooper_dig_loop
	};
const LOOPS = ['engine', 'dig'] as const satisfies readonly InvidLoopMoment[];

/** Smoothing of a level or a side as it moves, and of a loop swelling up from nothing (time constants, s). */
const FOLLOW_TAU = 0.05;
const SWELL_TAU = 0.12;
/** A loop let go, and a sound cut short, are gone in this long (s). */
const LETS_GO_S = 0.3;
const CUT_S = 0.06;
/** How near (m, along the ground) a Battloid is to the warning over it, to be the one. */
const SAME = 6;

type Heard = NonNullable<RunStep['scouts']>;

export interface InvidMomentAudio {
	/** Fetches the clips once the bus exists, ahead of the first of the bigger Invid. */
	warm(): void;
	/** Whether `moment` can be played now: until then its stand-in is. */
	ready(moment: InvidMoment): boolean;
	/** One step's events, with the Invid as that step left them. */
	step(heard: Heard, scouts: readonly Scout[], ear: Ear | null): void;
	/** Every frame: what goes on, and where all that sounds is now. */
	frame(scouts: readonly Scout[], ear: Ear | null): void;
	/** Lets go of everything (pause, the end, a new run). */
	stop(): void;
	/** What sounds now, for the checks. */
	readonly sounding: Readonly<Record<InvidMoment, number>>;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly level: GainNode;
	readonly pan: StereoPannerNode | null;
}
interface Once extends Voice {
	readonly moment: InvidOnceMoment;
	readonly base: number;
	at: Vec3;
	gain: number;
	/** The Battloid whose pods these are. */
	readonly id?: number;
}

export function createInvidMomentAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ lowPower = false }: { readonly lowPower?: boolean } = {}
): InvidMomentAudio {
	const buffers = new Map<InvidMomentClip, AudioBuffer>();
	const going: Readonly<Record<InvidLoopMoment, Map<number, Voice>>> = {
		engine: new Map(),
		dig: new Map()
	};
	const once = new Set<Once>();
	let made: AudioContext | null = null;
	let bursts = 0;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		once.clear();
		for (const loop of LOOPS) going[loop].clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(INVID_MOMENT_URLS) as InvidMomentClip[]) {
			const u = INVID_MOMENT_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Invid sound ${clip} unavailable:`, error));
		}
	}

	const takesOf = (moment: InvidMoment) =>
		INVID_MOMENTS[moment].clips.filter((c) => buffers.has(c));

	/** `clip` through a level (from `gain`) and a side, not yet started. */
	function voice(
		ctx: AudioContext,
		out: AudioNode,
		clip: InvidMomentClip,
		gain: number,
		side: number
	): Voice {
		const source = ctx.createBufferSource();
		source.buffer = buffers.get(clip)!;
		const level = ctx.createGain();
		level.gain.value = gain;
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		if (pan) pan.pan.value = side;
		source.connect(level);
		(pan ? level.connect(pan) : level).connect(out);
		return { source, level, pan };
	}

	function finished({ source, level, pan }: Voice) {
		source.disconnect();
		level.disconnect();
		pan?.disconnect();
	}

	function letGo({ source, level }: Voice, ctx: AudioContext, seconds: number) {
		const t = ctx.currentTime;
		level.gain.cancelScheduledValues(t);
		level.gain.setValueAtTime(level.gain.value, t);
		level.gain.setTargetAtTime(0, t, seconds / 5);
		source.stop(t + seconds);
	}

	function begin(
		ctx: AudioContext,
		out: AudioNode,
		loop: InvidLoopMoment,
		{ id, gain, pan, rate }: InvidLoopVoice
	) {
		const { start, end } = POINTS[loop];
		const v = voice(ctx, out, INVID_MOMENTS[loop].clips[0]!, 0, pan);
		const { source, level } = v;
		source.loop = true;
		source.loopStart = start;
		source.loopEnd = end;
		source.playbackRate.value = rate;
		level.gain.setTargetAtTime(gain, ctx.currentTime, SWELL_TAU);
		source.onended = () => finished(v);
		// Each from its own place in the loop, so two are never the one sound twice.
		source.start(ctx.currentTime, start + ((id * 0.37) % 1) * (end - start));
		going[loop].set(id, v);
	}

	function play(moment: InvidOnceMoment, at: Vec3, ear: Ear | null, id?: number) {
		const bus = engine.bus();
		const takes = takesOf(moment);
		if (!bus || bus.ctx.state !== 'running' || !takes.length) return;
		const { ctx, out, outside = out } = bus;
		const by = momentCarries(moment, at, ear);
		if (by <= 0) return;
		const clip = takes[moment === 'burst' ? bursts++ % takes.length : 0]!;
		const base = momentLevel(moment, clip);
		const mine = [...once].filter((v) => v.moment === moment);
		const slot = admitVoice(
			mine.map((v) => v.gain),
			base * by,
			INVID_MOMENTS[moment].voices[lowPower ? 'lowPower' : 'desktop']
		);
		if (slot === null) return;
		if (slot >= 0) cut(mine[slot]!, ctx);
		const v: Once = {
			...voice(ctx, outside, clip, base * by, momentPan(at, ear)),
			moment,
			base,
			at,
			gain: base * by,
			...(id === undefined ? {} : { id })
		};
		once.add(v);
		v.source.onended = () => {
			finished(v);
			once.delete(v);
		};
		v.source.start(ctx.currentTime);
	}

	function cut(v: Once, ctx: AudioContext) {
		once.delete(v);
		letGo(v, ctx, CUT_S);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		ready: (moment) => engine.bus()?.ctx === made && takesOf(moment).length > 0,
		step({ warns, breaks, bigDown }, scouts, ear) {
			const bus = engine.bus();
			if (!bus) return;
			load(bus.ctx);
			for (const at of warns ?? []) {
				// Core raises it straight over the Battloid's feet, so only the ground distance counts.
				let its: Scout | undefined;
				let best = SAME;
				for (const s of scouts) {
					if (s.royal?.act?.kind !== 'pods') continue;
					const d = Math.hypot(s.position.x - at.x, s.position.z - at.z);
					if (d < best) [its, best] = [s, d];
				}
				play('pods', at, ear, its?.id);
			}
			for (const at of breaks ?? []) play('burst', at, ear);
			for (const at of bigDown ?? []) play('bigDown', at, ear);
		},
		frame(scouts, ear) {
			const bus = engine.bus();
			if (!bus || bus.ctx !== made || bus.ctx.state !== 'running') return;
			const { ctx, out, outside = out } = bus;
			const t = ctx.currentTime;
			for (const v of [...once]) {
				if (v.id !== undefined) {
					// Shot down, or its pods shut on what is in them: nothing is coming.
					if (!podsOpen(scouts, v.id)) {
						cut(v, ctx);
						continue;
					}
					v.at = scouts.find((s) => s.id === v.id)!.position;
				}
				v.gain = v.base * momentCarries(v.moment, v.at, ear);
				v.level.gain.setTargetAtTime(v.gain, t, FOLLOW_TAU);
				v.pan?.pan.setTargetAtTime(momentPan(v.at, ear), t, FOLLOW_TAU);
			}
			for (const loop of LOOPS) {
				if (!takesOf(loop).length) continue;
				const on = going[loop];
				const wanted = loopVoices(loop, scouts, ear, new Set(on.keys()), lowPower);
				for (const [id, v] of [...on])
					if (!wanted.some((w) => w.id === id)) {
						on.delete(id);
						letGo(v, ctx, LETS_GO_S);
					}
				for (const w of wanted) {
					const v = on.get(w.id);
					if (!v) {
						begin(ctx, outside, loop, w);
						continue;
					}
					v.level.gain.setTargetAtTime(w.gain, t, SWELL_TAU);
					v.pan?.pan.setTargetAtTime(w.pan, t, FOLLOW_TAU);
				}
			}
		},
		stop() {
			if (!made) return;
			for (const v of [...once]) cut(v, made);
			for (const loop of LOOPS) {
				for (const v of going[loop].values()) letGo(v, made, LETS_GO_S);
				going[loop].clear();
			}
		},
		get sounding() {
			const count = (m: InvidOnceMoment) => [...once].filter((v) => v.moment === m).length;
			return {
				engine: going.engine.size,
				dig: going.dig.size,
				pods: count('pods'),
				burst: count('burst'),
				bigDown: count('bigDown')
			};
		}
	};
}
