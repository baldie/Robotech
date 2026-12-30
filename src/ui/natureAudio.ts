// The Earth town's bushes and rocks (#3466): pushed through, shot at, run into.
// Cut from David's city sounds, on the engine's bus so the Sound mute, the MIA hush
// and the hidden-tab suspend cover them. core/audio/nature says what plays; this
// fetches, decodes and plays it.
import grassOgg from '../../assets/audio/sfx/footsteps_grass.ogg?url';
import grassAac from '../../assets/audio/sfx/footsteps_grass.m4a?url';
import splinter1Ogg from '../../assets/audio/sfx/wood_splinter_1.ogg?url';
import splinter1Aac from '../../assets/audio/sfx/wood_splinter_1.m4a?url';
import splinter2Ogg from '../../assets/audio/sfx/wood_splinter_2.ogg?url';
import splinter2Aac from '../../assets/audio/sfx/wood_splinter_2.m4a?url';
import genericOgg from '../../assets/audio/sfx/small_generic_damage.ogg?url';
import genericAac from '../../assets/audio/sfx/small_generic_damage.m4a?url';
import concreteOgg from '../../assets/audio/sfx/concrete_damage.ogg?url';
import concreteAac from '../../assets/audio/sfx/concrete_damage.m4a?url';
import heavyOgg from '../../assets/audio/sfx/heavy_concrete_damage.ogg?url';
import heavyAac from '../../assets/audio/sfx/heavy_concrete_damage.m4a?url';
import {
	NATURE_CLIP_NAMES,
	NATURE_SOUND,
	naturePlay,
	type NatureClip,
	type NatureHit,
	type NatureKind,
	type NatureTurns
} from '../core/audio/nature';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari. The city's and the footsteps' own files, no new ones. */
export const NATURE_URLS: Readonly<Record<NatureClip, { ogg: string; aac: string }>> = {
	footsteps_grass: { ogg: grassOgg, aac: grassAac },
	wood_splinter_1: { ogg: splinter1Ogg, aac: splinter1Aac },
	wood_splinter_2: { ogg: splinter2Ogg, aac: splinter2Aac },
	small_generic_damage: { ogg: genericOgg, aac: genericAac },
	concrete_damage: { ogg: concreteOgg, aac: concreteAac },
	heavy_concrete_damage: { ogg: heavyOgg, aac: heavyAac }
};

/** Seconds a part comes up over, and a voice let go fades over: no click. */
const RISE_S = 0.004;
const CUT_S = 0.03;

export interface NatureAudio {
	/** Fetches the clips once the bus exists; asked again, nothing. */
	warm(): void;
	/** One thing met, `distance` m from the ear and `pan` to its side (-1..1). */
	hit(hit: NatureHit, distance: number, pan: number): void;
	/** Cuts whatever sounds or waits to: a run restart. */
	stop(): void;
}

interface Voice {
	readonly out: GainNode;
	readonly sources: Set<AudioBufferSourceNode>;
	/** When it starts, on the context's clock. */
	readonly at: number;
}

export function createNatureAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ lowPower, random = Math.random }: { lowPower: boolean; random?: () => number }
): NatureAudio {
	const buffers = new Map<NatureClip, AudioBuffer>();
	const voices: Record<NatureKind, Voice[]> = { bush: [], rock: [] };
	let turns: NatureTurns = {};
	let made: AudioContext | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		voices.bush = [];
		voices.rock = [];
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of NATURE_CLIP_NAMES) {
			const { ogg, aac } = NATURE_URLS[clip];
			get(vorbis ? ogg : aac)
				.catch(() => get(vorbis ? aac : ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Nature sound ${clip} unavailable:`, error));
		}
	}

	function cut(ctx: AudioContext, voice: Voice) {
		const t = ctx.currentTime;
		const { gain } = voice.out;
		gain.cancelScheduledValues(t);
		gain.setValueAtTime(gain.value, t);
		gain.linearRampToValueAtTime(0, t + CUT_S);
		for (const source of voice.sources) source.stop(t + CUT_S);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		hit(hit, distance, pan) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			const kind = NATURE_SOUND[hit.kind];
			const at = ctx.currentTime + hit.delayMs / 1000;
			const mine = voices[hit.kind];
			// Two bushes side by side, or the armour's gun on one rock: a patter, never a wash.
			if (mine.some((v) => Math.abs(at - v.at) * 1000 < kind.gapMs)) return;
			const next = naturePlay(turns, hit, distance, random);
			const { parts } = kind.takes[next.play.take]!;
			if (parts.some((p) => !buffers.has(p.clip))) return;
			turns = next.turns;
			if (mine.length >= kind.voices[lowPower ? 'lowPower' : 'desktop']) cut(ctx, mine.shift()!);

			const out = ctx.createGain();
			out.gain.value = next.play.gain;
			const dry = ctx.createBiquadFilter();
			dry.type = 'highpass';
			dry.frequency.value = kind.highpass;
			const panner =
				pan !== 0 && typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
			if (panner) panner.pan.value = pan;
			const to = bus.outside ?? bus.out;
			dry.connect(out);
			(panner ? out.connect(panner) : out).connect(to);

			const voice: Voice = { out, sources: new Set(), at };
			for (const p of parts) {
				const from = at + p.delayS;
				const end = from + p.take / p.rate;
				const level = 10 ** (p.db / 20);
				const source = ctx.createBufferSource();
				source.buffer = buffers.get(p.clip)!;
				source.playbackRate.value = p.rate;
				const gain = ctx.createGain();
				gain.gain.value = 0;
				gain.gain.setValueAtTime(0, from);
				gain.gain.linearRampToValueAtTime(level, from + RISE_S);
				gain.gain.setValueAtTime(level, end - p.fadeS);
				gain.gain.linearRampToValueAtTime(0, end);
				source.connect(gain);
				gain.connect(dry);
				source.onended = () => {
					source.disconnect();
					gain.disconnect();
					voice.sources.delete(source);
					if (voice.sources.size) return;
					for (const node of [dry, out, panner]) node?.disconnect();
					const i = voices[hit.kind].indexOf(voice);
					if (i >= 0) voices[hit.kind].splice(i, 1);
				};
				source.start(from, p.from, p.take);
				voice.sources.add(source);
			}
			mine.push(voice);
		},
		stop() {
			if (!made) return;
			for (const kind of ['bush', 'rock'] as const)
				for (const voice of voices[kind].splice(0)) cut(made, voice);
		}
	};
}
