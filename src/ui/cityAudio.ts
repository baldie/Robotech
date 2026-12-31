// The sound of the city breaking, and its bed (#225): David's own destruction
// sounds, played on the engine's bus so the Sound mute and the hidden-tab
// suspend cover them. core/audio/city decides what plays and how loud; this
// fetches and decodes the files, keeps the voices, and plays.
import carDamage1Ogg from '../../assets/audio/sfx/car_damage_1.ogg?url';
import carDamage1Aac from '../../assets/audio/sfx/car_damage_1.m4a?url';
import carDamage2Ogg from '../../assets/audio/sfx/car_damage_2.ogg?url';
import carDamage2Aac from '../../assets/audio/sfx/car_damage_2.m4a?url';
import concreteOgg from '../../assets/audio/sfx/concrete_damage.ogg?url';
import concreteAac from '../../assets/audio/sfx/concrete_damage.m4a?url';
import heavyOgg from '../../assets/audio/sfx/heavy_concrete_damage.ogg?url';
import heavyAac from '../../assets/audio/sfx/heavy_concrete_damage.m4a?url';
import largeTreeOgg from '../../assets/audio/sfx/large_tree_damage.ogg?url';
import largeTreeAac from '../../assets/audio/sfx/large_tree_damage.m4a?url';
import roofOgg from '../../assets/audio/sfx/roof_damage.ogg?url';
import roofAac from '../../assets/audio/sfx/roof_damage.m4a?url';
import generic2Ogg from '../../assets/audio/sfx/generic_damage_2.ogg?url';
import generic2Aac from '../../assets/audio/sfx/generic_damage_2.m4a?url';
import genericOgg from '../../assets/audio/sfx/small_generic_damage.ogg?url';
import genericAac from '../../assets/audio/sfx/small_generic_damage.m4a?url';
import smallTreeOgg from '../../assets/audio/sfx/small_tree_damage.ogg?url';
import smallTreeAac from '../../assets/audio/sfx/small_tree_damage.m4a?url';
import collapseOgg from '../../assets/audio/sfx/building_collapse.ogg?url';
import collapseAac from '../../assets/audio/sfx/building_collapse.m4a?url';
import splinter1Ogg from '../../assets/audio/sfx/wood_splinter_1.ogg?url';
import splinter1Aac from '../../assets/audio/sfx/wood_splinter_1.m4a?url';
import splinter2Ogg from '../../assets/audio/sfx/wood_splinter_2.ogg?url';
import splinter2Aac from '../../assets/audio/sfx/wood_splinter_2.m4a?url';
import splinter3Ogg from '../../assets/audio/sfx/wood_splinter_3.ogg?url';
import splinter3Aac from '../../assets/audio/sfx/wood_splinter_3.m4a?url';
import bedOgg from '../../assets/audio/sfx/city_ambiance_loop.ogg?url';
import bedAac from '../../assets/audio/sfx/city_ambiance_loop.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
	CITY_BED_FADE_IN_S,
	CITY_BED_FADE_OUT_S,
	CITY_IDLE,
	CITY_LIMITS,
	CITY_USES,
	CITY_VOICES,
	cityBedTarget,
	stepCity,
	type CityClass,
	type CityClip,
	type CityEvent,
	type CityHeard,
	type CityState
} from '../core/audio/city';
import type { EngineAudio } from './engineAudio';

type CityBus = NonNullable<ReturnType<EngineAudio['bus']>>;

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const CITY_URLS: Readonly<Record<CityClip, { ogg: string; aac: string }>> = {
	car_damage_1: { ogg: carDamage1Ogg, aac: carDamage1Aac },
	car_damage_2: { ogg: carDamage2Ogg, aac: carDamage2Aac },
	concrete_damage: { ogg: concreteOgg, aac: concreteAac },
	heavy_concrete_damage: { ogg: heavyOgg, aac: heavyAac },
	large_tree_damage: { ogg: largeTreeOgg, aac: largeTreeAac },
	roof_damage: { ogg: roofOgg, aac: roofAac },
	generic_damage_2: { ogg: generic2Ogg, aac: generic2Aac },
	small_generic_damage: { ogg: genericOgg, aac: genericAac },
	small_tree_damage: { ogg: smallTreeOgg, aac: smallTreeAac },
	building_collapse: { ogg: collapseOgg, aac: collapseAac },
	wood_splinter_1: { ogg: splinter1Ogg, aac: splinter1Aac },
	wood_splinter_2: { ogg: splinter2Ogg, aac: splinter2Aac },
	wood_splinter_3: { ogg: splinter3Ogg, aac: splinter3Aac }
};
/**
 * Clips fetched only once something asks for them (`prime`, or the first
 * time one is heard): a building coming down (#581) is heard only once one
 * falls, so a run that brings none down never pays for it. A wooden house's
 * splinters (#3454) are Earth's alone, which asks for them as it starts.
 */
export const CITY_LAZY: ReadonlySet<CityClip> = new Set<CityClip>([
	'building_collapse',
	...CITY_USES.timber.clips
]);
/** The city's bed (#225): both codecs, and where its loop sits. */
export const BED = { ogg: bedOgg, aac: bedAac, at: loops.city_ambiance_loop };

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = { city_ambiance_loop: BED, ...CITY_URLS } as const;

/** Seconds a voice let go for a newer one fades over, so it never clicks. */
const STEAL_FADE_S = 0.04;

export interface CityAudio {
	/** Things breaking, as heard; `delayMs` on, when a round is still in flight. */
	hear(heard: readonly CityHeard[], delayMs?: number): void;
	/** Every frame: the game clock (ms), and whether the run is in the city, and over. */
	frame(now: number, inCity: boolean, ended: boolean): void;
	/**
	 * Fetches an event's clips ahead of it (a lazy one, CITY_LAZY): a building
	 * rumbling (#581) asks for its collapse, which comes RUIN.rumbleS later.
	 */
	prime(event: CityEvent): void;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly cls: CityClass;
	/** Left or right of the ear (#561), when the sound has a side. */
	readonly panner?: StereoPannerNode;
}

/**
 * The city's sounds, on `engine`'s bus once the launch press has built it.
 * Until then (or with no sound at all) breaks go unheard; nothing queues.
 */
export function createCityAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{
		lowPower,
		bed: playBed = true,
		random = Math.random
	}: { lowPower: boolean; bed?: boolean; random?: () => number }
): CityAudio {
	const cap = lowPower ? CITY_VOICES.lowPower : CITY_VOICES.desktop;
	let state: CityState = CITY_IDLE;
	let clock = 0;
	const waiting: { due: number; heard: CityHeard }[] = [];
	const buffers = new Map<CityClip, AudioBuffer>();
	let bed: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	const voices: Voice[] = [];
	let bedGain: GainNode | null = null;
	let bedSource: AudioBufferSourceNode | null = null;
	let bedWanted = 0;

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

	/** The lazy clips asked for, and those fetched on this context. */
	const wanted = new Set<CityClip>();
	const asked = new Set<CityClip>();
	function fetchClip(ctx: AudioContext, clip: CityClip) {
		if (asked.has(clip)) return;
		asked.add(clip);
		decode(ctx, CITY_URLS[clip])
			.then((buffer) => buffers.set(clip, buffer))
			.catch((error: unknown) => console.warn(`City sound ${clip} unavailable:`, error));
	}
	function want(event: CityEvent) {
		for (const clip of CITY_USES[event].clips) {
			if (!CITY_LAZY.has(clip)) continue;
			wanted.add(clip);
			if (made) fetchClip(made, clip);
		}
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		asked.clear();
		for (const clip of Object.keys(CITY_URLS) as CityClip[])
			if (!CITY_LAZY.has(clip) || wanted.has(clip)) fetchClip(ctx, clip);
		if (playBed)
			decode(ctx, BED)
				.then((buffer) => (bed = buffer))
				.catch((error: unknown) => console.warn('City bed unavailable:', error));
	}

	function release(v: Voice) {
		v.source.disconnect();
		v.gain.disconnect();
		v.panner?.disconnect();
		const i = voices.indexOf(v);
		if (i >= 0) voices.splice(i, 1);
	}

	/** Lets the oldest voice (of `cls` if given) go, fading out. */
	function steal(ctx: AudioContext, cls?: CityClass) {
		const v = voices.find((x) => cls === undefined || x.cls === cls);
		if (!v) return;
		voices.splice(voices.indexOf(v), 1);
		const t = ctx.currentTime;
		v.gain.gain.cancelScheduledValues(t);
		v.gain.gain.setValueAtTime(v.gain.gain.value, t);
		v.gain.gain.linearRampToValueAtTime(0, t + STEAL_FADE_S);
		v.source.onended = () => {
			v.source.disconnect();
			v.gain.disconnect();
			v.panner?.disconnect();
		};
		v.source.stop(t + STEAL_FADE_S + 0.01);
	}

	function sound(bus: CityBus, heard: readonly CityHeard[]) {
		const step = stepCity(state, clock, heard, random);
		state = step.state;
		for (const play of step.plays) {
			const buffer = buffers.get(play.clip);
			if (!buffer) continue;
			const { ctx } = bus;
			// Outside, behind the walls with the pilot indoors; on the pilot's own building, a thump (#719).
			const out = (play.inside ? bus.thump : bus.outside) ?? bus.out;
			const mine = voices.filter((v) => v.cls === play.cls).length;
			if (mine >= CITY_LIMITS[play.cls].voices[lowPower ? 'lowPower' : 'desktop'])
				steal(ctx, play.cls);
			if (voices.length >= cap) steal(ctx);
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.playbackRate.value = play.rate;
			const gain = ctx.createGain();
			gain.gain.value = play.gain;
			source.connect(gain);
			// A side (#561): through a panner, where the browser has one.
			const panner =
				play.pan !== 0 && typeof ctx.createStereoPanner === 'function'
					? ctx.createStereoPanner()
					: undefined;
			if (panner) {
				panner.pan.value = play.pan;
				gain.connect(panner);
				panner.connect(out);
			} else gain.connect(out);
			const voice: Voice = { source, gain, cls: play.cls, ...(panner ? { panner } : {}) };
			voices.push(voice);
			source.onended = () => release(voice);
			if (play.from) source.start(0, play.from);
			else source.start();
		}
	}

	function keepBed(bus: CityBus, target: number) {
		const { ctx } = bus;
		// The city's bed is the street's: behind the walls with the pilot indoors (#719).
		const out = bus.outside ?? bus.out;
		if (target > 0 && bed && !bedSource) {
			const t = ctx.currentTime;
			// A fresh gain each time: the last bed's is still fading out and is let go with its source.
			bedGain = ctx.createGain();
			bedGain.gain.value = 0;
			bedGain.connect(out);
			const source = ctx.createBufferSource();
			source.buffer = bed;
			source.loop = true;
			source.loopStart = BED.at.start;
			source.loopEnd = BED.at.end;
			source.connect(bedGain);
			source.start(t);
			bedSource = source;
		}
		if (!bedSource || !bedGain || target === bedWanted) return;
		bedWanted = target;
		const t = ctx.currentTime;
		bedGain.gain.cancelScheduledValues(t);
		bedGain.gain.setValueAtTime(bedGain.gain.value, t);
		if (target > 0) bedGain.gain.setTargetAtTime(target, t, CITY_BED_FADE_IN_S / 3);
		else {
			// Out, then the loop is let go: a bed nobody hears is not worth decoding a frame of.
			bedGain.gain.setTargetAtTime(0, t, CITY_BED_FADE_OUT_S / 3);
			const source = bedSource;
			const gain = bedGain;
			bedSource = null;
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
			};
			source.stop(t + CITY_BED_FADE_OUT_S * 2);
		}
	}

	return {
		hear(heard, delayMs = 0) {
			for (const h of heard) {
				want(h.event);
				waiting.push({ due: clock + Math.max(0, delayMs), heard: h });
			}
		},
		prime: want,
		frame(now, inCity, ended) {
			clock = now;
			const bus = engine.bus();
			if (!bus) {
				waiting.length = 0;
				return;
			}
			load(bus.ctx);
			// A suspended context (a hidden tab) hears nothing, and queues nothing.
			if (bus.ctx.state !== 'running') {
				waiting.length = 0;
				return;
			}
			const due: CityHeard[] = [];
			for (let i = 0; i < waiting.length;) {
				if (waiting[i]!.due <= now) due.push(...waiting.splice(i, 1).map((w) => w.heard));
				else i++;
			}
			if (due.length) sound(bus, due);
			if (playBed) keepBed(bus, cityBedTarget(inCity, ended));
		}
	};
}
