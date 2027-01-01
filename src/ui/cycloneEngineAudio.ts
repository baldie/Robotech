// The Cyclone's engine (#4284): David's five files, set as
// core/audio/cycloneEngine says, on the engine's bus, so the Sound mute, the
// MIA hush, the tunnel and the hidden-tab suspend cover them. One engine under
// this pilot, and one for a Cyclone rolling on with nobody on it (#3816), from
// where it is. Fetched on Earth only; a file still loading is joined part way.
import idleOgg from '../../assets/audio/sfx/cyclone_idle.ogg?url';
import idleAac from '../../assets/audio/sfx/cyclone_idle.m4a?url';
import rideOgg from '../../assets/audio/sfx/cyclone_ride_loop.ogg?url';
import rideAac from '../../assets/audio/sfx/cyclone_ride_loop.m4a?url';
import boostOgg from '../../assets/audio/sfx/cyclone_boost_loop.ogg?url';
import boostAac from '../../assets/audio/sfx/cyclone_boost_loop.m4a?url';
import startOgg from '../../assets/audio/sfx/cyclone_start.ogg?url';
import startAac from '../../assets/audio/sfx/cyclone_start.m4a?url';
import revOgg from '../../assets/audio/sfx/cyclone_rev.ogg?url';
import revAac from '../../assets/audio/sfx/cyclone_rev.m4a?url';
import points from '../../assets/audio/sfx/loops.json';
import {
	CYCLONE_LOOPS,
	ENGINE_OFF,
	UNHEARD,
	engineMix,
	failEngine,
	isRunning,
	isSilent,
	revEngine,
	stepEngine,
	type ClipSet,
	type CycloneEngineClip,
	type EngineHeard,
	type EngineSound
} from '../core/audio/cycloneEngine';
import { looseShare } from '../core/audio/cycloneHum';
import { tramChimePan, type TramEar } from '../core/audio/tram';
import type { Vec3 } from '../core/math';

/** The built URLs: each OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const CYCLONE_ENGINE_URLS: Readonly<
	Record<CycloneEngineClip, { readonly ogg: string; readonly aac: string }>
> = {
	cyclone_idle: { ogg: idleOgg, aac: idleAac },
	cyclone_ride_loop: { ogg: rideOgg, aac: rideAac },
	cyclone_boost_loop: { ogg: boostOgg, aac: boostAac },
	cyclone_start: { ogg: startOgg, aac: startAac },
	cyclone_rev: { ogg: revOgg, aac: revAac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = CYCLONE_ENGINE_URLS;

/** Seconds a setting glides over, as a time constant: a frame or two. */
const TAU = 0.03;
/** A frame longer than this (s) is a stall, not time the engine spent. */
const MOST_S = 0.1;

/** A Cyclone rolling on with nobody on it (#3816). */
export interface LooseHeard {
	readonly at: Vec3;
	readonly engine: EngineHeard;
}

export interface CycloneEngineAudio {
	/** Fetches and decodes the files ahead of the first ride. */
	warm(): void;
	/** The starter tried with nothing in the tank. */
	fail(): void;
	/** Pulling away hard from a stop (core's `revsNow`). */
	rev(): void;
	/** Every frame: the engine ridden, those rolling on alone, and the ear. Null holds all, silent, where they are: paused. */
	frame(
		heard: {
			readonly engine: EngineHeard;
			readonly loose?: readonly LooseHeard[];
			readonly ear?: TramEar | null;
		} | null
	): void;
	/** Cuts and forgets everything: run ended or reset (#3791). */
	stop(): void;
	/** What sounds now, for the checks. */
	readonly sounding: { readonly engine: boolean; readonly loose: boolean };
}

interface Source {
	readonly node: AudioBufferSourceNode;
	readonly gain: GainNode;
	/** What else goes once it has ended. */
	then?: () => void;
}
/** One engine: how it sounds, and what plays it while it does. */
interface Engine {
	sound: EngineSound;
	out: { readonly level: GainNode; readonly pan: StereoPannerNode | null } | null;
	readonly playing: Map<CycloneEngineClip, Source>;
	/** One-shots begun and over, till core lets go of them: never played twice. */
	readonly over: Set<CycloneEngineClip>;
}
const engineOf = (sound: EngineSound): Engine => ({
	sound,
	out: null,
	playing: new Map(),
	over: new Set()
});

export function createCycloneEngineAudio(engine: {
	bus(): { readonly ctx: BaseAudioContext; readonly out: AudioNode } | null;
}): CycloneEngineAudio {
	let made: BaseAudioContext | null = null;
	let last = 0;
	const buffers = new Map<CycloneEngineClip, AudioBuffer>();
	let ridden = engineOf(UNHEARD);
	let loose = engineOf(UNHEARD);
	/** Where the loose one was last: it dies from there. */
	let at: Vec3 | null = null;

	function load(ctx: BaseAudioContext) {
		if (made === ctx) return;
		made = ctx;
		last = ctx.currentTime;
		buffers.clear();
		ridden = engineOf(ridden.sound);
		loose = engineOf(loose.sound);
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const [name, u] of Object.entries(CYCLONE_ENGINE_URLS) as [
			CycloneEngineClip,
			{ readonly ogg: string; readonly aac: string }
		][])
			get(vorbis ? u.ogg : u.aac)
				.catch((first: unknown) => get(vorbis ? u.aac : u.ogg).catch(() => Promise.reject(first)))
				.then((buffer) => {
					if (made === ctx) buffers.set(name, buffer);
				})
				.catch((error: unknown) => console.warn(`Cyclone sound ${name} unavailable:`, error));
	}

	function cut(e: Engine, clip: CycloneEngineClip, ctx: BaseAudioContext) {
		const source = e.playing.get(clip);
		if (!source) return;
		e.playing.delete(clip);
		source.gain.gain.setTargetAtTime(0, ctx.currentTime, TAU);
		source.node.stop(ctx.currentTime + TAU * 8);
	}

	function follow(
		e: Engine,
		clip: CycloneEngineClip,
		to: ClipSet,
		atS: number | null,
		ctx: BaseAudioContext
	) {
		const t = ctx.currentTime;
		const source = e.playing.get(clip);
		if (source) {
			source.gain.gain.setTargetAtTime(to.gain, t, TAU);
			source.node.playbackRate.setTargetAtTime(to.rate, t, TAU);
			return;
		}
		const buffer = buffers.get(clip);
		if (!buffer || !e.out || e.over.has(clip) || (atS ?? 0) >= buffer.duration) return;
		const node = ctx.createBufferSource();
		node.buffer = buffer;
		node.playbackRate.value = to.rate;
		const gain = ctx.createGain();
		// A one-shot from its top hits at once; a loop, or a file joined part way, comes up.
		gain.gain.value = atS !== null && atS < MOST_S ? to.gain : 0;
		gain.gain.setTargetAtTime(to.gain, t, TAU);
		node.connect(gain);
		gain.connect(e.out.level);
		const mine: Source = { node, gain };
		node.onended = () => {
			node.disconnect();
			gain.disconnect();
			mine.then?.();
			if (e.playing.get(clip) !== mine) return;
			e.playing.delete(clip);
			e.over.add(clip);
		};
		if (atS === null) {
			const { start, end } = points[clip as (typeof CYCLONE_LOOPS)[number]];
			node.loop = true;
			node.loopStart = start;
			node.loopEnd = end;
			node.start(t, start);
		} else node.start(t, atS);
		e.playing.set(clip, mine);
	}

	/** Lets go of everything `e` plays. */
	function release(e: Engine, ctx: BaseAudioContext) {
		const last = [...e.playing.values()].at(-1);
		const was = e.out;
		e.out = null;
		if (was) {
			was.level.gain.setTargetAtTime(0, ctx.currentTime, TAU);
			const part = () => {
				was.level.disconnect();
				was.pan?.disconnect();
			};
			// Once the last of them has faded.
			if (last) last.then = part;
			else part();
		}
		for (const clip of [...e.playing.keys()]) cut(e, clip, ctx);
		e.over.clear();
	}

	function play(
		e: Engine,
		share: number,
		side: number,
		held: boolean,
		ctx: BaseAudioContext,
		out: AudioNode
	) {
		if (isSilent(e.sound)) return release(e, ctx);
		if (!e.out) {
			const level = ctx.createGain();
			// Mono files on both speakers in full, as the stereo ones: the panner would halve them.
			level.channelCount = 2;
			level.channelCountMode = 'explicit';
			level.gain.value = share;
			const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
			if (pan) level.connect(pan);
			(pan ?? level).connect(out);
			e.out = { level, pan };
		}
		e.out.level.gain.setTargetAtTime(held ? 0 : share, ctx.currentTime, TAU);
		e.out.pan?.pan.setTargetAtTime(side, ctx.currentTime, TAU);
		if (held) {
			// Picked up from where they were: the loops anywhere, a one-shot at its own place.
			for (const clip of [...e.playing.keys()]) cut(e, clip, ctx);
			return;
		}
		const { loops, shots } = engineMix(e.sound);
		for (const clip of CYCLONE_LOOPS)
			if (loops[clip].gain > 0) follow(e, clip, loops[clip], null, ctx);
			else cut(e, clip, ctx);
		for (const clip of ['cyclone_start', 'cyclone_rev'] as const) {
			const shot = shots[clip];
			if (shot) follow(e, clip, shot, shot.atS, ctx);
			else {
				cut(e, clip, ctx);
				e.over.delete(clip);
			}
		}
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		fail() {
			ridden.sound = failEngine(ridden.sound);
		},
		rev() {
			ridden.sound = revEngine(ridden.sound);
		},
		frame(heard) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			const dt = Math.min(MOST_S, Math.max(0, ctx.currentTime - last));
			last = ctx.currentTime;
			const ear = heard?.ear ?? null;
			const off = (p: Vec3) =>
				ear ? Math.hypot(p.x - ear.eye.x, p.y - ear.eye.y, p.z - ear.eye.z) : Infinity;
			if (heard) {
				const [near] = [...(heard.loose ?? [])].sort((a, b) => off(a.at) - off(b.at));
				// Jumped off it (#3816): the engine that was under them is the one that rolls on.
				if (
					near &&
					heard.engine.engine === 'off' &&
					isSilent(loose.sound) &&
					isRunning(ridden.sound)
				) {
					release(loose, ctx);
					loose = ridden;
					ridden = engineOf(stepEngine(UNHEARD, ENGINE_OFF, 0));
				}
				if (near) at = near.at;
				ridden.sound = stepEngine(ridden.sound, heard.engine, dt);
				loose.sound = near
					? // First heard rolling, it runs already.
						stepEngine(isRunning(loose.sound) ? loose.sound : UNHEARD, near.engine, dt)
					: stepEngine(loose.sound, { ...ENGINE_OFF, engine: 'dying' }, dt);
			}
			const held = !heard;
			play(ridden, 1, 0, held, ctx, out);
			play(
				loose,
				at && heard ? looseShare(off(at)) : 0,
				at ? tramChimePan(at, ear) : 0,
				held,
				ctx,
				out
			);
		},
		stop() {
			if (made) for (const e of [ridden, loose]) release(e, made);
			ridden = engineOf(UNHEARD);
			loose = engineOf(UNHEARD);
			at = null;
		},
		get sounding() {
			return { engine: !isSilent(ridden.sound), loose: !isSilent(loose.sound) };
		}
	};
}
