import jetOgg from '../../assets/audio/sfx/jet_engine_loop.ogg?url';
import jetAac from '../../assets/audio/sfx/jet_engine_loop.m4a?url';
import burnerOgg from '../../assets/audio/sfx/afterburner_loop.ogg?url';
import burnerAac from '../../assets/audio/sfx/afterburner_loop.m4a?url';
import intruderOgg from '../../assets/audio/sfx/meltrandi_flight_loop.ogg?url';
import intruderAac from '../../assets/audio/sfx/meltrandi_flight_loop.m4a?url';
import catapultOgg from '../../assets/audio/sfx/catapult.ogg?url';
import catapultAac from '../../assets/audio/sfx/catapult.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import { CATAPULT_GAIN, CATAPULT_OFFSET } from '../core/audio/catapult';
import { engineMix, pickEngineLevel } from '../core/audio/engine';
import { pickIntruderLevel, type IntruderVoice } from '../core/audio/intruder';
import { SPOOL_SECONDS, stepThrust } from '../core/exhaust/plume';
import { preferPlaybackSession } from './audioSession';

/** What the music's launch press and mute button drive (src/ui/music.ts). */
export interface Sfx {
	/** Call from inside a user gesture: the first call makes the AudioContext. */
	resume(): void;
	setMuted(muted: boolean): void;
}

export interface EngineAudio extends Sfx {
	/** Every frame: the fighter's engine demand (core/exhaust thrustTarget) and the frame time. */
	update(target: number, dtMs: number): void;
	/** Every frame: the intruder's flight sound (core/audio/intruder intruderVoice). */
	intruder(voice: IntruderVoice): void;
	/** The catapult fires (core/run catapultFired, #168): plays its one-shot once. */
	catapult(): void;
}

/** One window of the master bus, linear full scale (1 = 0 dBFS). */
export interface AudioLevel {
	readonly peak: number;
	readonly rms: number;
	/** False if any sample was NaN or infinite. */
	readonly finite: boolean;
}

/**
 * What the headless audio check (#109, tools/release/audio-check.ts) reads as
 * `window.__robotechAudio`. Reading costs nothing until level() is first
 * called, which taps the master bus with an AnalyserNode.
 */
export interface AudioProbe {
	/** Built URLs of every encoded loop, by file name, so the check can decode both codecs. */
	readonly files: Readonly<Record<string, string>>;
	/** 'none' before the launch gesture, 'refused' if the browser would not make one, else the AudioContext's state. */
	state(): string;
	/** The codec the loops are playing in, once they are. */
	codec(): 'ogg' | 'aac' | null;
	/** The live AudioParam values; null before the graph exists. */
	params(): {
		master: number;
		jetGain: number;
		jetRate: number;
		burnerGain: number;
		burnerRate: number;
		intruderGain: number;
		intruderPan: number;
	} | null;
	/** The latest window of the master bus, after the mute; null before the graph exists. */
	level(): AudioLevel | null;
	/** How many times the catapult's one-shot has started (#168). */
	catapults(): number;
}

declare global {
	interface Window {
		__robotechAudio?: AudioProbe;
	}
}

export interface EngineAudioDeps {
	createContext(): AudioContext;
	load(url: string): Promise<ArrayBuffer>;
	/** Whether the browser plays Vorbis; Safari gets AAC, as the music does. */
	ogg: boolean;
	doc: EventTarget & { readonly hidden: boolean };
	/** Hands out the probe for the headless audio check. */
	expose?: (probe: AudioProbe) => void;
	/** Called once, inside the gesture, just before the AudioContext is made (#116). */
	preparePlayback?: () => void;
}

/** Seconds AudioParams take to settle on each frame's value: smooth, no zipper noise. */
const GLIDE = 0.03;
/** A thrust change smaller than this is inaudible: a settled engine sets no params. */
const SETTLED = 1e-4;
/** The intruder's gain and pan settle a little slower: a hidden intruder fades, it does not cut. */
const INTRUDER_GLIDE = 0.05;

function browserDeps(): EngineAudioDeps | null {
	if (typeof AudioContext === 'undefined') return null;
	return {
		createContext: () => new AudioContext(),
		load: async (url) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return response.arrayBuffer();
		},
		ogg: new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '',
		doc: document,
		expose: (probe) => (window.__robotechAudio = probe),
		preparePlayback: () => preferPlaybackSession(navigator)
	};
}

const silent: EngineAudio = {
	resume() {},
	setMuted() {},
	update() {},
	intruder() {},
	catapult() {}
};

/** An encoded file, in both codecs. */
interface Sound {
	readonly name: string;
	readonly ogg: string;
	readonly aac: string;
}
/** A looped file and where its loop sits (loops.json). */
interface Layer extends Sound {
	readonly at: { readonly start: number; readonly end: number };
}
/** The catapult's kick (#168): played whole, once per launch. */
const CATAPULT: Sound = { name: 'catapult', ogg: catapultOgg, aac: catapultAac };
const JET: Layer = { name: 'jet_engine_loop', ogg: jetOgg, aac: jetAac, at: loops.jet_engine_loop };
const BURNER: Layer = {
	name: 'afterburner_loop',
	ogg: burnerOgg,
	aac: burnerAac,
	at: loops.afterburner_loop
};
const INTRUDER: Layer = {
	name: 'meltrandi_flight_loop',
	ogg: intruderOgg,
	aac: intruderAac,
	at: loops.meltrandi_flight_loop
};

/**
 * The player's engine sound (#92): the jet loop, pitched and levelled by
 * thrust, with the afterburner loop on top while boost lights the burners.
 * The intruder's flight loop (#145) shares the context and the master gain,
 * so the one mute and the hidden-tab suspend cover it too, as they cover the
 * catapult's one-shot (#168), which plays with the engine and at its trim.
 * Files load at once; the graph is built on the first resume(), which the
 * music calls from the launch press, so it needs no gesture of its own.
 * `?engine=off` turns the engine off, `?engine=<dB>` trims it;
 * `?intruder=` does the same for the intruder.
 */
export function createEngineAudio(
	search: string,
	deps: EngineAudioDeps | null = browserDeps()
): EngineAudio {
	const level = pickEngineLevel(search);
	const intruderLevel = pickIntruderLevel(search);
	if ((level === null && intruderLevel === null) || !deps) return silent;
	const { createContext, load, ogg, doc } = deps;
	const layers = [
		...(level === null ? [] : [JET, BURNER]),
		...(intruderLevel === null ? [] : [INTRUDER])
	];
	const sounds: Sound[] = [...layers, ...(level === null ? [] : [CATAPULT])];
	const fetchLayer = (sound: Sound, vorbis: boolean) => load(vorbis ? sound.ogg : sound.aac);
	const files = sounds.map((sound) => fetchLayer(sound, ogg));
	for (const file of files) file.catch(() => {}); // reported once the graph is built
	let ctx: AudioContext | null = null;
	let graph: {
		master: GainNode;
		jet: GainNode;
		burner: GainNode;
		intruder: GainNode;
		pan: StereoPannerNode | null;
		catapult: GainNode;
	} | null = null;
	/** The catapult's decoded buffer, once it is. */
	let kick: AudioBuffer | null = null;
	let kicks = 0;
	/** Each layer's playbackRate, once its loop plays. */
	const rates = new Map<Layer, AudioParam>();
	const rate = (layer: Layer) => rates.get(layer) ?? null;
	/** The intruder's voice as last given, and as last applied (null before the loops play). */
	let voice: IntruderVoice = { gain: 0, pan: 0 };
	let voiced: IntruderVoice | null = null;
	let playing: 'ogg' | 'aac' | null = null;
	let analyser: AnalyserNode | null = null;
	let samples: Float32Array<ArrayBuffer> | null = null;
	let thrust = 0;
	/** The thrust the params were last set from; NaN before the graph plays. */
	let applied = NaN;
	let muted = false;
	let refused = false;

	function loop(
		c: AudioContext,
		buffer: AudioBuffer,
		at: { start: number; end: number },
		out: GainNode
	) {
		const source = c.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.loopStart = at.start;
		source.loopEnd = at.end;
		source.connect(out);
		source.start(0, at.start);
		return source.playbackRate;
	}

	function build(c: AudioContext) {
		const master = c.createGain();
		master.gain.value = muted ? 0 : 1;
		master.connect(c.destination);
		const jet = c.createGain();
		const burner = c.createGain();
		jet.gain.value = burner.gain.value = 0;
		jet.connect(master);
		burner.connect(master);
		const intruder = c.createGain();
		intruder.gain.value = 0;
		// Every current browser has a StereoPannerNode; without one it plays centred.
		const pan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
		if (pan) {
			intruder.connect(pan);
			pan.connect(master);
		} else intruder.connect(master);
		const catapult = c.createGain();
		catapult.gain.value = CATAPULT_GAIN * (level ?? 0);
		catapult.connect(master);
		graph = { master, jet, burner, intruder, pan, catapult };
		const out = new Map([
			[JET, jet],
			[BURNER, burner],
			[INTRUDER, intruder]
		]);
		// canPlayType is a promise the decoder does not always keep; if the
		// chosen codec will not load or decode, try the other once (#102 review).
		// Each layer settles on its own, so one bad file silences only itself.
		const decodeLayer = (layer: Sound, i: number) =>
			files[i]!.then((data) => c.decodeAudioData(data))
				.then((buffer) => ({ buffer, vorbis: ogg }))
				.catch((first: unknown) =>
					fetchLayer(layer, !ogg)
						.then((data) => c.decodeAudioData(data))
						.then((buffer) => ({ buffer, vorbis: !ogg }))
						.catch(() => Promise.reject(first))
				);
		void Promise.allSettled(sounds.map(decodeLayer)).then((results) => {
			const failed: string[] = [];
			const errors: unknown[] = [];
			results.forEach((result, i) => {
				const sound = sounds[i]!;
				if (result.status === 'rejected') {
					failed.push(sound.name);
					errors.push(result.reason);
					return;
				}
				if (sound === CATAPULT) kick = result.value.buffer;
				else {
					const layer = sound as Layer;
					rates.set(layer, loop(c, result.value.buffer, layer.at, out.get(layer)!));
				}
				playing ??= result.value.vorbis ? 'ogg' : 'aac';
			});
			if (failed.length) console.warn(`Engine sound: ${failed.join(', ')} unavailable:`, ...errors);
			apply(0);
			voiced = null;
			speak(0);
		});
	}

	function apply(glide: number) {
		if (!ctx || !graph) return;
		applied = thrust;
		const mix = engineMix(thrust, level ?? 0);
		const t = ctx.currentTime;
		const set = (param: AudioParam | null, value: number) =>
			glide > 0 ? param?.setTargetAtTime(value, t, glide) : param && (param.value = value);
		set(graph.jet.gain, mix.jetGain);
		set(graph.burner.gain, mix.burnerGain);
		set(rate(JET), mix.jetRate);
		set(rate(BURNER), mix.burnerRate);
	}

	/** Sends the intruder's voice to the graph once its loop plays, if it moved. */
	function speak(glide: number) {
		if (!ctx || !graph || !rates.has(INTRUDER) || intruderLevel === null) return;
		if (
			voiced &&
			Math.abs(voice.gain - voiced.gain) < SETTLED &&
			Math.abs(voice.pan - voiced.pan) < SETTLED
		)
			return;
		voiced = voice;
		const t = ctx.currentTime;
		const set = (param: AudioParam | undefined, value: number) => {
			if (!param) return;
			if (glide > 0) param.setTargetAtTime(value, t, glide);
			else param.value = value;
		};
		set(graph.intruder.gain, voice.gain * intruderLevel);
		set(graph.pan?.pan, voice.pan);
	}

	deps.expose?.({
		files: {
			'jet_engine_loop.ogg': jetOgg,
			'jet_engine_loop.m4a': jetAac,
			'afterburner_loop.ogg': burnerOgg,
			'afterburner_loop.m4a': burnerAac,
			'catapult.ogg': catapultOgg,
			'catapult.m4a': catapultAac,
			'meltrandi_flight_loop.ogg': intruderOgg,
			'meltrandi_flight_loop.m4a': intruderAac
		},
		state: () => (refused ? 'refused' : (ctx?.state ?? 'none')),
		codec: () => playing,
		params: () =>
			graph && {
				master: graph.master.gain.value,
				jetGain: graph.jet.gain.value,
				jetRate: rate(JET)?.value ?? 0,
				burnerGain: graph.burner.gain.value,
				burnerRate: rate(BURNER)?.value ?? 0,
				intruderGain: graph.intruder.gain.value,
				intruderPan: graph.pan?.pan.value ?? 0
			},
		level() {
			if (!ctx || !graph) return null;
			if (!analyser) {
				analyser = ctx.createAnalyser();
				graph.master.connect(analyser);
			}
			if (samples?.length !== analyser.fftSize) samples = new Float32Array(analyser.fftSize);
			analyser.getFloatTimeDomainData(samples);
			let peak = 0,
				sum = 0,
				finite = true;
			for (const x of samples) {
				if (!Number.isFinite(x)) finite = false;
				else {
					peak = Math.max(peak, Math.abs(x));
					sum += x * x;
				}
			}
			return { peak, rms: Math.sqrt(sum / samples.length), finite };
		},
		catapults: () => kicks
	});

	doc.addEventListener('visibilitychange', () => {
		if (!ctx) return;
		void (doc.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
	});

	return {
		resume() {
			if (refused) return;
			if (!ctx) {
				// Privacy modes, fingerprint blockers and old WebViews can refuse
				// an AudioContext; the game must fly on in silence (#102 review).
				try {
					// So the iOS silent switch does not mute the engine (#116).
					deps.preparePlayback?.();
				} catch {
					// Asking is a courtesy; the engine plays either way.
				}
				try {
					ctx = createContext();
				} catch (error) {
					refused = true;
					console.warn('Engine sound unavailable:', error);
					return;
				}
				build(ctx);
			}
			if (ctx.state !== 'running' && !doc.hidden) void ctx.resume().catch(() => {});
		},
		setMuted(value) {
			muted = value;
			if (ctx && graph) graph.master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
		},
		update(target, dtMs) {
			thrust = stepThrust(thrust, target, dtMs, SPOOL_SECONDS);
			if (!(Math.abs(thrust - applied) < SETTLED)) apply(GLIDE);
		},
		intruder(next) {
			voice = next;
			speak(INTRUDER_GLIDE);
		},
		catapult() {
			if (!ctx || !graph || !kick) return;
			const source = ctx.createBufferSource();
			source.buffer = kick;
			source.connect(graph.catapult);
			source.start(ctx.currentTime, CATAPULT_OFFSET);
			kicks++;
		}
	};
}
