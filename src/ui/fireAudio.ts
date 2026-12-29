// Fire on Earth, heard (#3452): David's fire_crackle_loop, one voice for each
// fire near the ear, on the engine's bus so the Sound mute, the hidden-tab
// suspend and the MIA hush cover it, and behind the walls with the pilot
// indoors (#719). core/audio/fire says what burns and how it is heard; this
// remembers which wrecks still burn, fetches the file at the first fire and
// keeps the voices.
import fireOgg from '../../assets/audio/sfx/fire_crackle_loop.ogg?url';
import fireAac from '../../assets/audio/sfx/fire_crackle_loop.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
	FIRE,
	firesBurning,
	firesHeard,
	wrecksAfter,
	type BurningWreck,
	type FireCity
} from '../core/audio/fire';
import type { Ear } from '../core/audio/intruder';
import type { MovedCar } from '../core/drive';
import type { Run, RunStep } from '../core/run';
import type { EngineAudio } from './engineAudio';

/** The built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const FIRE_URLS = { fire_crackle_loop: { ogg: fireOgg, aac: fireAac } } as const;

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = FIRE_URLS;
const LOOP = loops.fire_crackle_loop;

/** Seconds the level and the side follow the ear over. */
const FOLLOW_S = 0.05;

export interface FireAudio {
	/** Every step the run took: the cars it blew burn on for a while. */
	step(step: Pick<RunStep, 'run' | 'carBlasts' | 'street'>): void;
	/** Every frame: the run, its moved cars where they are drawn, the city, and the ear. A null city silences it. */
	frame(
		run: Pick<Run, 'clock' | 'drive' | 'street'>,
		cars: readonly MovedCar[],
		city: FireCity | null,
		ear: Ear | null
	): void;
	/** How many fires sound now, for the checks. */
	readonly playing: number;
}

interface Voice {
	readonly source: AudioBufferSourceNode;
	/** Its level and side, following the ear. */
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
	/** Its coming up and dying down. */
	readonly life: GainNode;
}

export function createFireAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ lowPower = false }: { lowPower?: boolean } = {}
): FireAudio {
	const most = lowPower ? FIRE.voices.lowPower : FIRE.voices.desktop;
	const voices = new Map<string, Voice>();
	let wrecks: readonly BurningWreck[] = [];
	let buffer: AudioBuffer | null = null;
	let made: AudioContext | null = null;
	/** Voices started: each comes in at its own place in the loop, so two never crackle in step. */
	let started = 0;

	function decode(ctx: AudioContext): Promise<AudioBuffer> {
		const { ogg, aac } = FIRE_URLS.fire_crackle_loop;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		// If the codec canPlayType chose will not decode, the other gets one try.
		return get(vorbis ? ogg : aac).catch((first: unknown) =>
			get(vorbis ? aac : ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffer = null;
		voices.clear();
		decode(ctx)
			.then((decoded) => {
				if (made === ctx) buffer = decoded;
			})
			.catch((error: unknown) => console.warn('The fire sound is unavailable:', error));
	}

	function light(ctx: AudioContext, out: AudioNode, level: number, side: number): Voice | null {
		if (!buffer) return null;
		const t = ctx.currentTime;
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.loopStart = LOOP.start;
		source.loopEnd = LOOP.end;
		const gain = ctx.createGain();
		gain.gain.setValueAtTime(level, t);
		const life = ctx.createGain();
		life.gain.setValueAtTime(0, t);
		life.gain.linearRampToValueAtTime(1, t + FIRE.riseS);
		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		source.connect(gain);
		gain.connect(life);
		if (pan) {
			pan.pan.setValueAtTime(side, t);
			life.connect(pan);
			pan.connect(out);
		} else life.connect(out);
		source.onended = () => {
			for (const node of [source, gain, life, pan]) node?.disconnect();
		};
		source.start(t, LOOP.start + ((started++ * 0.382) % 1) * (LOOP.end - LOOP.start));
		return { source, gain, pan, life };
	}

	function letDie(ctx: AudioContext, { source, life }: Voice) {
		const t = ctx.currentTime;
		life.gain.cancelScheduledValues(t);
		life.gain.setValueAtTime(life.gain.value, t);
		life.gain.linearRampToValueAtTime(0, t + FIRE.dieS);
		source.stop(t + FIRE.dieS + 0.01);
	}

	return {
		step(step) {
			wrecks = wrecksAfter(wrecks, step);
		},
		frame(run, cars, city, ear) {
			const heard =
				city && ear ? firesHeard(firesBurning(run, cars, wrecks, city, ear.eye), ear, most) : [];
			if (!heard.length && !voices.size) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx } = bus;
			load(ctx);
			// A suspended context (a hidden tab) changes nothing; it picks up where it was.
			if (ctx.state !== 'running') return;
			for (const [key, voice] of voices) {
				if (heard.some((h) => h.key === key)) continue;
				voices.delete(key);
				letDie(ctx, voice);
			}
			const t = ctx.currentTime;
			for (const { key, gain, pan } of heard) {
				const voice = voices.get(key);
				if (voice) {
					voice.gain.gain.setTargetAtTime(gain, t, FOLLOW_S);
					voice.pan?.pan.setTargetAtTime(pan, t, FOLLOW_S);
					continue;
				}
				// Not decoded yet: it comes up on a later frame, if it still burns.
				const lit = light(ctx, bus.outside ?? bus.out, gain, pan);
				if (lit) voices.set(key, lit);
			}
		},
		get playing() {
			return voices.size;
		}
	};
}
