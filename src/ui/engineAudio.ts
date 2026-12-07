import jetOgg from '../../assets/audio/sfx/jet_engine_loop.ogg?url';
import jetAac from '../../assets/audio/sfx/jet_engine_loop.m4a?url';
import burnerOgg from '../../assets/audio/sfx/afterburner_loop.ogg?url';
import burnerAac from '../../assets/audio/sfx/afterburner_loop.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import { engineMix, pickEngineLevel } from '../core/audio/engine';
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
	} | null;
	/** The latest window of the master bus, after the mute; null before the graph exists. */
	level(): AudioLevel | null;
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

const silent: EngineAudio = { resume() {}, setMuted() {}, update() {} };

/**
 * The player's engine sound (#92): the jet loop, pitched and levelled by
 * thrust, with the afterburner loop on top while boost lights the burners.
 * Files load at once; the graph is built on the first resume(), which the
 * music calls from the launch press, so it needs no gesture of its own.
 * `?engine=off` turns it off, `?engine=<dB>` trims it.
 */
export function createEngineAudio(
	search: string,
	deps: EngineAudioDeps | null = browserDeps()
): EngineAudio {
	const level = pickEngineLevel(search);
	if (level === null || !deps) return silent;
	const { createContext, load, ogg, doc } = deps;
	const fetchPair = (vorbis: boolean) =>
		Promise.all([load(vorbis ? jetOgg : jetAac), load(vorbis ? burnerOgg : burnerAac)]);
	const files = fetchPair(ogg);
	files.catch(() => {}); // reported once the graph is built
	let ctx: AudioContext | null = null;
	let graph: { master: GainNode; jet: GainNode; burner: GainNode } | null = null;
	let jetRate: AudioParam | null = null;
	let burnerRate: AudioParam | null = null;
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
		graph = { master, jet, burner };
		const decode = (pair: Promise<[ArrayBuffer, ArrayBuffer]>) =>
			pair.then(([a, b]) => Promise.all([c.decodeAudioData(a), c.decodeAudioData(b)]));
		// canPlayType is a promise the decoder does not always keep; if the
		// chosen codec will not load or decode, try the other once (#102 review).
		let vorbis = ogg;
		decode(files)
			.catch((first: unknown) => {
				vorbis = !ogg;
				return decode(fetchPair(vorbis)).catch(() => Promise.reject(first));
			})
			.then(([a, b]) => {
				jetRate = loop(c, a, loops.jet_engine_loop, jet);
				burnerRate = loop(c, b, loops.afterburner_loop, burner);
				playing = vorbis ? 'ogg' : 'aac';
				apply(0);
			})
			.catch((error: unknown) => console.warn('Engine sound unavailable:', error));
	}

	function apply(glide: number) {
		if (!ctx || !graph) return;
		applied = thrust;
		const mix = engineMix(thrust, level!);
		const t = ctx.currentTime;
		const set = (param: AudioParam | null, value: number) =>
			glide > 0 ? param?.setTargetAtTime(value, t, glide) : param && (param.value = value);
		set(graph.jet.gain, mix.jetGain);
		set(graph.burner.gain, mix.burnerGain);
		set(jetRate, mix.jetRate);
		set(burnerRate, mix.burnerRate);
	}

	deps.expose?.({
		files: {
			'jet_engine_loop.ogg': jetOgg,
			'jet_engine_loop.m4a': jetAac,
			'afterburner_loop.ogg': burnerOgg,
			'afterburner_loop.m4a': burnerAac
		},
		state: () => (refused ? 'refused' : (ctx?.state ?? 'none')),
		codec: () => playing,
		params: () =>
			graph && {
				master: graph.master.gain.value,
				jetGain: graph.jet.gain.value,
				jetRate: jetRate?.value ?? 0,
				burnerGain: graph.burner.gain.value,
				burnerRate: burnerRate?.value ?? 0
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
		}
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
		}
	};
}
