import jetOgg from '../../assets/audio/sfx/jet_engine_loop.ogg?url';
import jetAac from '../../assets/audio/sfx/jet_engine_loop.m4a?url';
import burnerOgg from '../../assets/audio/sfx/afterburner_loop.ogg?url';
import burnerAac from '../../assets/audio/sfx/afterburner_loop.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import { engineMix, pickEngineLevel } from '../core/audio/engine';
import { SPOOL_SECONDS, stepThrust } from '../core/exhaust/plume';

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

export interface EngineAudioDeps {
	createContext(): AudioContext;
	load(url: string): Promise<ArrayBuffer>;
	/** Whether the browser plays Vorbis; Safari gets AAC, as the music does. */
	ogg: boolean;
	doc: EventTarget & { readonly hidden: boolean };
}

/** Seconds AudioParams take to settle on each frame's value: smooth, no zipper noise. */
const GLIDE = 0.03;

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
		doc: document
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
	const files = Promise.all([load(ogg ? jetOgg : jetAac), load(ogg ? burnerOgg : burnerAac)]);
	files.catch(() => {}); // reported once the graph is built
	let ctx: AudioContext | null = null;
	let graph: { master: GainNode; jet: GainNode; burner: GainNode } | null = null;
	let jetRate: AudioParam | null = null;
	let burnerRate: AudioParam | null = null;
	let thrust = 0;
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
		files
			.then(([a, b]) => Promise.all([c.decodeAudioData(a), c.decodeAudioData(b)]))
			.then(([a, b]) => {
				jetRate = loop(c, a, loops.jet_engine_loop, jet);
				burnerRate = loop(c, b, loops.afterburner_loop, burner);
				apply(0);
			})
			.catch((error: unknown) => console.warn('Engine sound unavailable:', error));
	}

	function apply(glide: number) {
		if (!ctx || !graph) return;
		const mix = engineMix(thrust, level!);
		const t = ctx.currentTime;
		const set = (param: AudioParam | null, value: number) =>
			glide > 0 ? param?.setTargetAtTime(value, t, glide) : param && (param.value = value);
		set(graph.jet.gain, mix.jetGain);
		set(graph.burner.gain, mix.burnerGain);
		set(jetRate, mix.jetRate);
		set(burnerRate, mix.burnerRate);
	}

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
			apply(GLIDE);
		}
	};
}
