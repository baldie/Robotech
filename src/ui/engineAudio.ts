import jetOgg from '../../assets/audio/sfx/jet_engine_loop.ogg?url';
import jetAac from '../../assets/audio/sfx/jet_engine_loop.m4a?url';
import burnerOgg from '../../assets/audio/sfx/afterburner_loop.ogg?url';
import burnerAac from '../../assets/audio/sfx/afterburner_loop.m4a?url';
import intruderOgg from '../../assets/audio/sfx/meltrandi_flight_loop.ogg?url';
import intruderAac from '../../assets/audio/sfx/meltrandi_flight_loop.m4a?url';
import catapultOgg from '../../assets/audio/sfx/catapult.ogg?url';
import catapultAac from '../../assets/audio/sfx/catapult.m4a?url';
import battleOgg from '../../assets/audio/sfx/battle_ambience_loop.ogg?url';
import battleAac from '../../assets/audio/sfx/battle_ambience_loop.m4a?url';
import whooshOgg from '../../assets/audio/sfx/whoosh.ogg?url';
import whooshAac from '../../assets/audio/sfx/whoosh.m4a?url';
import loops from '../../assets/audio/sfx/loops.json';
import {
	AMBIENCE_FADE_IN_S,
	AMBIENCE_FADE_OUT_S,
	AMBIENCE_GAIN,
	AMBIENCE_LOWPASS_HZ,
	pickAmbienceLevel,
	FLYBY_WHOOSH,
	pickWhooshLevel
} from '../core/audio/ambience';
import { CATAPULT_GAIN, CATAPULT_OFFSET, DOORS_RATE } from '../core/audio/catapult';
import {
	createPipClock,
	LAUNCH_GAIN,
	LAUNCH_LAYERS,
	LOCK_TONE,
	stepPips,
	type LockToneState
} from '../core/audio/missile';
import { engineMix, pickEngineLevel } from '../core/audio/engine';
import { masterLevel, MIA_HUSH_TAU } from '../core/audio/miaHush';
import { pickMuffle } from '../core/audio/muffle';
import { pickFilmLevel, pickFilmSet, type FilmUseName } from '../core/audio/film';
import type { MateEngine } from '../core/audio/mates';
import { AIRBORNE_FADE_MS, pickIntruderLevel, type IntruderVoice } from '../core/audio/intruder';
import { SPOOL_SECONDS, stepThrust } from '../core/exhaust/plume';
import { createDuck, type Duck } from './duck';
import { preferPlaybackSession } from './audioSession';
import { createFilmAudio, filmFiles, type FilmControls } from './filmAudio';
import { createMuffleBus, type MuffleBus } from './muffleAudio';
import { createTunnelBus, type TunnelBus } from './tunnelAudio';

/** What the music's launch press and mute button drive (src/ui/music.ts). */
export interface Sfx {
	/** Call from inside a user gesture: the first call makes the AudioContext. */
	resume(): void;
	setMuted(muted: boolean): void;
}

export interface EngineAudio extends Sfx {
	/**
	 * Every frame: the fighter's engine demand (core/exhaust thrustTarget) and
	 * the frame time. `lit` false (core/run engineLit, #730) is the engines
	 * shut down, the note spooling to silence rather than to idle; default on.
	 */
	update(target: number, dtMs: number, lit?: boolean): void;
	/** Every frame: whether the distant battle ambience loop should sound (#4395); default on. */
	ambience(on: boolean): void;
	/** Every frame: the intruder's flight sound (core/audio/intruder intruderVoice). */
	intruder(voice: IntruderVoice): void;
	/** Every frame in a shared world (#3034): the other players' engines that are heard, each by its seat. */
	mates(engines: readonly MateEngine[]): void;
	/** The catapult fires (core/run catapultFired, #168): plays its one-shot once. */
	catapult(): void;
	/**
	 * The fighter went fast past a building (#1382, RunStep `flyby`): one
	 * whoosh at FLYBY_GAIN. Turns and rolls no longer whoosh.
	 */
	flyby(): void;
	/** The doors behind the craft meet (core/run doorsShut, #200): the catapult's hit, slowed. */
	doors(): void;
	/** A restart: the door sound fades out rather than play on into the new run. */
	stopDoors(): void;
	/** The intruder's star glint (#268): a short high "shing", a fast-attack sine sweep. A placeholder. */
	glint(): void;
	/** The player's salvo leaves (#221): the whoosh slowed and stacked, centred, at once. */
	missileLaunch(): void;
	/** Every frame: the missiles' seeker (#221), building a lock, locked, or quiet. */
	lockTone(state: LockToneState, dtMs: number): void;
	/**
	 * Every frame: the boss's lock on the player (#1395, the `lock` body event
	 * until its `salvo`): the seeker's own locked pips, on a clock of their
	 * own, so the warning is the game's existing lock sound, no new audio.
	 */
	warnTone(on: boolean, dtMs: number): void;
	/**
	 * Target acquire's snap (#266): the seeker's two pips (#221), seeking then
	 * locked, back to back. No new sound: the lock language's first word.
	 */
	acquireTick(): void;
	/**
	 * David's film clips (#310, src/ui/filmAudio.ts): boost's ignition, the
	 * alarm, the transforms and gear, Guardian's and Battloid's feet (which
	 * replace #218's slowed catapult), the battle's distant fire, and the
	 * seams for kills and the player's gun.
	 */
	readonly film: FilmControls;
	/**
	 * The context and the bus to play into, before the mute (#363's glass,
	 * src/ui/glassAudio.ts); null before the launch press builds it, or with
	 * no sound at all. `own` (#637, #3461) is the killing blow's fader, past
	 * the MIA hush and under the mute and world cover. `outside` (#719,
	 * core/audio/muffle) is where the world outside a building plays, muffled
	 * with the pilot indoors; `thump` a hit on the pilot's own building. Both
	 * absent with the muffle off: use `out`. `voice` (#4164) is where the Regis speaks: under
	 * the mute and the MIA hush, but past the walls and `duck`; `lastWord` is past the hush too.
	 * `song` (#4287) is `out` for Minmei's disc: the same sound, but the hush leaves it be, for
	 * music has a slower fade of its own at MIA (ui/cassetteAudio).
	 */
	bus(): {
		readonly ctx: AudioContext;
		readonly out: AudioNode;
		readonly own?: AudioNode;
		readonly outside?: AudioNode;
		readonly thump?: AudioNode;
		readonly voice?: AudioNode;
		readonly lastWord?: AudioNode;
		readonly song?: AudioNode;
	} | null;
	/** Once a frame (#4164): all but the Regis's own voice down to `level` (0 to 1), and back up, smoothly. */
	duck(level: number): void;
	/**
	 * MIA (#637, core/audio/miaHush): true fades every sound on the master out
	 * in about 150 ms, the killing blow's explosion aside; false brings them back.
	 */
	hush(hushed: boolean): void;
	/**
	 * The world is covered (#3304, src/ui/worldCover.ts): true silences everything
	 * here, the killing blow's own fader too, until the picture shows.
	 */
	cover(covered: boolean): void;
	/** Settles once every file asked for so far is in, or has failed (#4500): the loading card waits on it. */
	loaded(): Promise<void>;
	/**
	 * Every frame (#719, core/audio/muffle): the pilot on foot under a roof.
	 * True glides the outside bus behind the walls; false brings the street
	 * back. Nothing with the experiment off.
	 */
	muffle(indoors: boolean): void;
	/**
	 * Every frame (#2225, core/audio/tunnel): the player inside Macross City's
	 * boulevard tunnel. True glides engine/SFX into the concrete echo bus; false
	 * returns to dry open air. Nothing with the experiment off.
	 */
	tunnel(inside: boolean): void;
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
		/** The battle ambience's gain (#228): 0 until its loop plays, then fading in. */
		ambienceGain: number;
	} | null;
	/**
	 * The latest window of the master bus, after the mute; null before the
	 * graph exists. Given a layer (#228), that layer's own output before the
	 * master, so a quiet bed can be heard apart from the engine over it.
	 */
	level(layer?: 'ambience' | 'whoosh'): AudioLevel | null;
	/**
	 * Starts holding the master bus's peak on the audio thread (#168 review),
	 * where a busy main thread cannot miss a sample. Resolves false where the
	 * browser has no AudioWorklet or before the graph exists. Arms once.
	 * Given 'whoosh' (#228 review), holds that layer's own tap instead, so a
	 * short whoosh is heard however busy the main thread is.
	 */
	holdPeak(layer?: 'whoosh'): Promise<boolean>;
	/**
	 * The bus since holdPeak, as far as the audio thread has reported: its
	 * peak and RMS, and the span covered (`from`, `to`) and the last kick's
	 * start (`kickAt`), in context seconds. Null before it is armed.
	 */
	heldPeak(layer?: 'whoosh'): HeldPeak | null;
	/** How many times the catapult's one-shot has started (#168). */
	catapults(): number;
	/** The muffle's indoors (#719): the pilot on foot under a roof; null with the muffle off (#993). */
	indoors?(): boolean | null;
	/** Boulevard tunnel acoustics (#2225): true inside the tunnel; null with the experiment off. */
	inTunnel?(): boolean | null;
	/** How many whooshes have started (#228), and the gain the last one played at. */
	whooshes(): { readonly count: number; readonly gain: number };
	/** How many times each film use has started a clip (#310); absent with `?film=off`. */
	film?(): Readonly<Record<FilmUseName, number>>;
	/**
	 * Built URLs of every sound the game loads only where it is needed (the
	 * city's, the car alarms, glass, footsteps and doors), by file name, so the
	 * check can decode them without flying there (#570). Loads their modules
	 * when called, never before: the game's own lazy loading is untouched.
	 */
	lazyFiles(): Promise<Readonly<Record<string, string>>>;
}

export interface HeldPeak extends AudioLevel {
	readonly from: number;
	readonly to: number;
	readonly kickAt: number | null;
}

/**
 * The peak hold's processor, loaded from a Blob only when the audio check
 * arms it: never in play. Posts its running totals every 16 render quanta.
 */
const PEAK_PROCESSOR = `
registerProcessor('robotech-peak', class extends AudioWorkletProcessor {
	peak = 0; sumSquares = 0; frames = 0; finite = true; blocks = 0;
	process(inputs) {
		const input = inputs[0] ?? [];
		let n = 0;
		for (const channel of input) {
			n = channel.length;
			for (const x of channel) {
				if (!Number.isFinite(x)) { this.finite = false; continue; }
				const a = Math.abs(x);
				if (a > this.peak) this.peak = a;
				this.sumSquares += x * x / input.length;
			}
		}
		this.frames += n || 128;
		if (++this.blocks % 16 === 0)
			this.port.postMessage({ peak: this.peak, sumSquares: this.sumSquares, frames: this.frames, finite: this.finite });
		return true;
	}
});
`;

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

/** What the peak hold's processor posts: running totals since it was armed. */
interface HeldTotals {
	peak: number;
	sumSquares: number;
	frames: number;
	finite: boolean;
}

/** Seconds AudioParams take to settle on each frame's value: smooth, no zipper noise. */
const GLIDE = 0.03;
/** A thrust change smaller than this is inaudible: a settled engine sets no params. */
const SETTLED = 1e-4;
/** Another player's engine follows them over about this long (time constant, s): their poses come 20 times a second. */
const MATE_GLIDE = 0.08;
interface MateLoop {
	readonly source: AudioBufferSourceNode;
	readonly gain: GainNode;
	readonly pan: StereoPannerNode | null;
}
/** The intruder's gain and pan settle over AIRBORNE_FADE_MS (#1865): take-off, landing and a hidden intruder fade, they do not cut. */
const INTRUDER_GLIDE = AIRBORNE_FADE_MS / 3000;
/** Smooth easing for flyby Doppler pitch shift (#2227): snappy on close passes, never spikes on camera cuts. */
const DOPPLER_GLIDE = 0.05;
/** A kick that decodes later than this short of the sound's end is dropped: only its tail is left. */
const CATAPULT_TAIL = 0.3;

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

const silentFilm: FilmControls = {
	frame() {},
	alarm() {},
	transform() {},
	fold() {},
	stopFold() {},
	takeoff() {},
	exit() {},
	hop() {},
	gear() {},
	wantFootsteps() {},
	footfall() {},
	kill() {},
	breachTorn() {},
	missileBurst() {},
	carBlast() {},
	buildingBlast() {},
	discInsert() {},
	shutterSlam() {},
	liftChime() {},
	tramChime() {},
	hangarLift() {},
	alert() {},
	gun() {},
	foes() {},
	hullEcho() {},
	stop() {}
};

const silent: EngineAudio = {
	film: silentFilm,
	resume() {},
	setMuted() {},
	update() {},
	ambience() {},
	intruder() {},
	mates() {},
	catapult() {},
	flyby() {},
	doors() {},
	stopDoors() {},
	glint() {},
	missileLaunch() {},
	lockTone() {},
	warnTone() {},
	acquireTick() {},
	bus: () => null,
	hush() {},
	cover() {},
	loaded: () => Promise.resolve(),
	duck() {},
	muffle() {},
	tunnel() {}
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
/** The distant battle (#228): looped under everything from the launch press. */
const AMBIENCE: Layer = {
	name: 'battle_ambience_loop',
	ogg: battleOgg,
	aac: battleAac,
	at: loops.battle_ambience_loop
};
/** The whoosh (#228): played whole, on each fly-by past a building (#1382). */
const WHOOSH: Sound = { name: 'whoosh', ogg: whooshOgg, aac: whooshAac };

/** Target acquire's two pips (#266): the second starts this long after the first, s. */
export const ACQUIRE_PIP_GAP_S = 0.06;

/** The glint's "shing" (#268): a 1.2 s sine sweep up, a 6 ms attack, falling away. */
const GLINT_SOUND = { fromHz: 2400, toHz: 5200, sweep: 0.25, seconds: 1.2, gain: 0.07 };

/**
 * The player's engine sound (#92): the jet loop, pitched and levelled by
 * thrust, with the afterburner loop on top while boost lights the burners.
 * The intruder's flight loop (#145) shares the context and the master gain,
 * so the one mute and the hidden-tab suspend cover it too, as they cover the
 * catapult's one-shot (#168), which plays with the engine and at its trim.
 * Files load at once; the graph is built on the first resume(), which the
 * music calls from the launch press, so it needs no gesture of its own.
 * The battle ambience and the fly-by whoosh (#228, #1382) join the same bus.
 * David's film clips (#310) play on the same bus too (src/ui/filmAudio.ts).
 * `?engine=off` turns the engine off, `?engine=<dB>` trims it;
 * `?intruder=`, `?ambience=`, `?whoosh=` and `?film=` do the same for theirs.
 * `footsteps`: whether Guardian is in this run, so its feet are fetched (#310).
 * `now`: the run's clock, ms, which a late alarm is timed on (#570); the
 * page's by default.
 */
export function createEngineAudio(
	search: string,
	deps: EngineAudioDeps | null = browserDeps(),
	{ footsteps = false, now }: { footsteps?: boolean; now?: () => number } = {}
): EngineAudio {
	const level = pickEngineLevel(search);
	const intruderLevel = pickIntruderLevel(search);
	const ambienceLevel = pickAmbienceLevel(search);
	const whooshLevel = pickWhooshLevel(search);
	const filmLevel = pickFilmLevel(search);
	if (
		[level, intruderLevel, ambienceLevel, whooshLevel, filmLevel].every((l) => l === null) ||
		!deps
	) {
		return silent;
	}
	const { createContext, ogg, doc } = deps;
	/** Files on their way (#4500). */
	const coming = new Set<Promise<unknown>>();
	const load = (url: string) => {
		const file = deps.load(url);
		const gone = () => void coming.delete(file);
		coming.add(file);
		file.then(gone, gone);
		return file;
	};
	const film =
		filmLevel === null
			? null
			: createFilmAudio(
					{ load, ogg },
					{
						level: filmLevel,
						ambience: ambienceLevel,
						footsteps,
						set: pickFilmSet(search),
						...(now ? { now } : {})
					}
				);
	const layers = [
		...(level === null ? [] : [JET, BURNER]),
		...(intruderLevel === null ? [] : [INTRUDER]),
		...(ambienceLevel === null ? [] : [AMBIENCE])
	];
	const sounds: Sound[] = [
		...layers,
		...(level === null ? [] : [CATAPULT]),
		...(whooshLevel === null ? [] : [WHOOSH])
	];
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
		ambience: GainNode;
		whoosh: GainNode;
		/** Where the world outside plays. */
		world: AudioNode;
	} | null = null;
	/** The jet loop, decoded, and the other players' engines playing it (#3034), by seat. */
	let jetLoop: AudioBuffer | null = null;
	const mates = new Map<number, MateLoop>();
	/** The whoosh's decoded buffer, once it is; how many have played, and the last one's gain (#228). */
	let rush: AudioBuffer | null = null;
	let whooshes = 0;
	let whooshGain = 0;
	let pips = createPipClock();
	let warnPips = createPipClock();
	/** One of the seeker's pips (#221), `delayS` from now, on the master. */
	const pip = (state: 'seeking' | 'locked', delayS: number) => {
		if (!ctx || !graph || ctx.state !== 'running') return;
		const tone = LOCK_TONE[state];
		const t = ctx.currentTime + delayS;
		const end = t + tone.lengthMs / 1000;
		const osc = ctx.createOscillator();
		osc.type = LOCK_TONE.wave;
		osc.frequency.value = tone.hz;
		const gain = ctx.createGain();
		// A few ms of ramp each end: no click.
		gain.gain.setValueAtTime(0, t);
		gain.gain.linearRampToValueAtTime(tone.gain, t + 0.005);
		gain.gain.setValueAtTime(tone.gain, end - 0.008);
		gain.gain.linearRampToValueAtTime(0, end);
		osc.connect(gain);
		gain.connect(graph.master);
		osc.onended = () => {
			osc.disconnect();
			gain.disconnect();
		};
		osc.start(t);
		osc.stop(end + 0.01);
	};
	/** The catapult's decoded buffer, once it is. */
	let kick: AudioBuffer | null = null;
	let kicks = 0;
	/** The door sound while it plays (#200), so a restart can stop it. */
	let doorSound: { source: AudioBufferSourceNode; fade: GainNode } | null = null;
	/** The audio check's peak holds (#168 review), by tap: each armed once, and what it last reported. */
	let worklet: Promise<void> | null = null;
	const holds = new Map<'master' | 'whoosh', Promise<boolean>>();
	const helds = new Map<'master' | 'whoosh', Omit<HeldPeak, 'kickAt'>>();
	/** When the last kick started, context time. */
	let kickAt: number | null = null;
	/** When a kick came before the buffer decoded (context time); null if none waits. */
	let pendingKick: number | null = null;
	/** Each layer's playbackRate, once its loop plays. */
	const rates = new Map<Layer, AudioParam>();
	const rate = (layer: Layer) => rates.get(layer) ?? null;
	/** The intruder's voice as last given, and as last applied (null before the loops play). */
	let voice: IntruderVoice = { gain: 0, pan: 0 };
	let voiced: IntruderVoice | null = null;
	let playing: 'ogg' | 'aac' | null = null;
	/** The audio check's taps, by the node each listens to: made on first read. */
	const analysers = new Map<AudioNode, AnalyserNode>();
	let samples: Float32Array<ArrayBuffer> | null = null;
	let thrust = 0;
	/** The thrust the params were last set from; NaN before the graph plays. */
	let applied = NaN;
	/** The engines running (#730): 1 lit, 0 shut down, eased as thrust is. */
	let running = 1;
	let ran = NaN;
	/** The distant battle ambience (#4395): fades silent on wave endings and back in on resume. */
	let ambienceOn = true;
	let ambienceReady = false;
	let muted = false;
	/** MIA (#637): the master is down, with the mute. */
	let hushed = false;
	/** The world is covered (#3304): everything is down, the killing blow's fader too. */
	let covered = false;
	/** The master and the killing blow's fader, each to where it stands now. */
	const levels = (tau: number) => {
		if (!ctx || !graph) return;
		graph.master.gain.setTargetAtTime(masterLevel(muted, hushed || covered), ctx.currentTime, tau);
		own?.gain.setTargetAtTime(masterLevel(muted, covered), ctx.currentTime, tau);
		hers?.gain.setTargetAtTime(masterLevel(muted, hushed || covered), ctx.currentTime, tau);
		lastWord?.gain.setTargetAtTime(masterLevel(muted, covered), ctx.currentTime, tau);
	};
	/** The Regis's voice (#4164): beside the master and the killing blow's fader, past `ducked`, which both go through. */
	let hers: GainNode | null = null;
	let lastWord: GainNode | null = null;
	let ducked: Duck | null = null;
	/** Minmei's disc (#4287): onto the bus, and through `songPast` round the hush for as long as it is on. */
	let song: GainNode | null = null;
	let songPast: GainNode | null = null;
	/** The killing blow's own fader (#637): past the hush, under the mute. */
	let own: GainNode | null = null;
	/** Muffled indoors (#719): the experiment, the outside bus once built, and whether the pilot is indoors. */
	const muffleOn = pickMuffle(search);
	let walls: MuffleBus | null = null;
	let indoors = false;
	/** Boulevard tunnel acoustics (#2225, standard): the parallel echo bus once built, and tunnel state. */
	let tunnelBus: TunnelBus | null = null;
	let inTunnelState = false;
	let refused = false;

	function loop(
		c: AudioContext,
		buffer: AudioBuffer,
		at: { start: number; end: number },
		out: AudioNode
	) {
		const source = c.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.loopStart = at.start;
		source.loopEnd = at.end;
		source.connect(out);
		source.start(0, at.start);
		return source;
	}

	function build(c: AudioContext) {
		const master = c.createGain();
		master.gain.value = masterLevel(muted, hushed || covered);
		// Boulevard tunnel acoustics (#2225): parallel slapback + low-mid shelf before master.
		tunnelBus = createTunnelBus(c, master);
		tunnelBus?.set(inTunnelState, false);
		const sfxOut = tunnelBus?.input ?? master;
		// Muffled indoors (#719): the world outside plays through its own bus, behind
		// the walls with the pilot indoors. Off, the world plays into sfxOut.
		walls = muffleOn ? createMuffleBus(c, sfxOut) : null;
		walls?.set(indoors, false);
		const world = walls?.input ?? sfxOut;
		const jet = c.createGain();
		const burner = c.createGain();
		jet.gain.value = burner.gain.value = 0;
		jet.connect(world);
		burner.connect(world);
		const intruder = c.createGain();
		intruder.gain.value = 0;
		// Every current browser has a StereoPannerNode; without one it plays centred.
		const pan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
		if (pan) {
			intruder.connect(pan);
			pan.connect(world);
		} else intruder.connect(world);
		const catapult = c.createGain();
		catapult.gain.value = CATAPULT_GAIN * (level ?? 0);
		catapult.connect(world);
		// The battle is far off: a low-pass takes its crackle away (#228). Every
		// current browser has a BiquadFilterNode; without one it plays unfiltered.
		const ambience = c.createGain();
		ambience.gain.value = 0;
		ambience.connect(world);
		let ambienceIn: AudioNode = ambience;
		if (typeof c.createBiquadFilter === 'function') {
			const far = c.createBiquadFilter();
			far.type = 'lowpass';
			far.frequency.value = AMBIENCE_LOWPASS_HZ;
			far.connect(ambience);
			ambienceIn = far;
		}
		const whoosh = c.createGain();
		whoosh.gain.value = whooshLevel ?? 0;
		whoosh.connect(world);
		graph = { master, jet, burner, intruder, pan, catapult, ambience, whoosh, world };
		// The film clips (#310): on the master (through the outside bus, #719), the battle's distant fire through the ambience's low-pass.
		// The killing blow (#637) plays on past the MIA hush: on a fader of its own, under the mute.
		// What the pilot sets off by hand (#993, core/audio/film HEARD_NEAR) straight onto the master, never behind the walls.
		own = c.createGain();
		own.gain.value = masterLevel(muted, covered);
		// Both dip under the Regis (#4164), whose own voice goes round it.
		ducked = createDuck(c, c.destination);
		master.connect(ducked.input);
		own.connect(ducked.input);
		hers = c.createGain();
		hers.gain.value = masterLevel(muted, hushed || covered);
		hers.connect(c.destination);
		lastWord = c.createGain();
		lastWord.gain.value = masterLevel(muted, covered);
		lastWord.connect(c.destination);
		song = c.createGain();
		song.connect(sfxOut);
		songPast = c.createGain();
		songPast.gain.value = hushed ? 1 : 0;
		song.connect(songPast);
		songPast.connect(own);
		film?.attach(c, world, ambienceIn, own, sfxOut);
		const out = new Map<Layer, AudioNode>([
			[JET, jet],
			[BURNER, burner],
			[INTRUDER, intruder],
			[AMBIENCE, ambienceIn]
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
		// Each sound starts as soon as it decodes (#228 review): the 1 MB battle
		// loop must never hold back the engine or the catapult's kick.
		const started = sounds.map((sound, i) =>
			decodeLayer(sound, i).then(({ buffer, vorbis }) => {
				playing ??= vorbis ? 'ogg' : 'aac';
				if (sound === CATAPULT) {
					kick = buffer;
					if (pendingKick !== null) {
						// The stroke has already started: join it where the sound would be.
						const late = c.currentTime - pendingKick;
						pendingKick = null;
						if (late < kick.duration - CATAPULT_OFFSET - CATAPULT_TAIL) playKick(late);
					}
					return;
				}
				if (sound === WHOOSH) {
					rush = buffer;
					return;
				}
				const layer = sound as Layer;
				rates.set(layer, loop(c, buffer, layer.at, out.get(layer)!).playbackRate);
				if (layer === JET) jetLoop = buffer;
				// Found, not switched on: the battle fades up as the launch begins.
				if (layer === AMBIENCE) {
					ambienceReady = true;
					if (ambienceOn) {
						ambience.gain.setTargetAtTime(
							AMBIENCE_GAIN * (ambienceLevel ?? 0),
							c.currentTime,
							AMBIENCE_FADE_IN_S / 3
						);
					}
				}
				apply(0);
				voiced = null;
				speak(0);
			})
		);
		// One warning, once everything has settled, naming whatever would not play.
		void Promise.allSettled(started).then((results) => {
			const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [sounds[i]!.name] : []));
			const errors = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
			if (failed.length) console.warn(`Engine sound: ${failed.join(', ')} unavailable:`, ...errors);
		});
	}

	/** Starts the catapult's one-shot, `late` seconds into it, and lets it go when it ends. */
	function playKick(late: number) {
		if (!ctx || !graph || !kick) return;
		const source = ctx.createBufferSource();
		source.buffer = kick;
		source.connect(graph.catapult);
		source.onended = () => source.disconnect();
		source.start(ctx.currentTime, CATAPULT_OFFSET + late);
		kickAt = ctx.currentTime - late;
		kicks++;
	}

	/** Plays one whoosh (#228) at `gain` and `rate`, and lets it go when it ends. */
	function playWhoosh(gain: number, rate: number) {
		if (!ctx || !graph || !rush || ctx.state !== 'running') return;
		const source = ctx.createBufferSource();
		source.buffer = rush;
		source.playbackRate.value = rate;
		const shot = ctx.createGain();
		shot.gain.value = gain;
		source.connect(shot);
		shot.connect(graph.whoosh);
		source.onended = () => {
			source.disconnect();
			shot.disconnect();
		};
		source.start(ctx.currentTime);
		whooshes++;
		whooshGain = gain * (whooshLevel ?? 0);
	}

	function apply(glide: number) {
		if (!ctx || !graph) return;
		applied = thrust;
		ran = running;
		const mix = engineMix(thrust, (level ?? 0) * running);
		const t = ctx.currentTime;
		const set = (param: AudioParam | null, value: number) =>
			glide > 0 ? param?.setTargetAtTime(value, t, glide) : param && (param.value = value);
		set(graph.jet.gain, mix.jetGain);
		set(graph.burner.gain, mix.burnerGain);
		set(rate(JET), mix.jetRate);
		set(rate(BURNER), mix.burnerRate);
	}

	/** Each of `engines` on a loop of its own (#3034); one no longer among them fades and ends. */
	function matesTo(engines: readonly MateEngine[]) {
		if (!ctx || !graph || !jetLoop || level === null) return;
		const t = ctx.currentTime;
		for (const [id, m] of mates) {
			if (engines.some((e) => e.id === id)) continue;
			m.gain.gain.setTargetAtTime(0, t, MATE_GLIDE);
			m.source.stop(t + 5 * MATE_GLIDE);
			mates.delete(id);
		}
		for (const { id, gain, pan, rate } of engines) {
			let m = mates.get(id);
			if (!m) {
				m = mateLoop(ctx, jetLoop, graph.world);
				mates.set(id, m);
			}
			m.gain.gain.setTargetAtTime(gain * level, t, MATE_GLIDE);
			m.pan?.pan.setTargetAtTime(pan, t, MATE_GLIDE);
			m.source.playbackRate.setTargetAtTime(rate, t, MATE_GLIDE);
		}
	}

	function mateLoop(c: AudioContext, buffer: AudioBuffer, world: AudioNode): MateLoop {
		const gain = c.createGain();
		gain.gain.value = 0;
		const pan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
		if (pan) {
			gain.connect(pan);
			pan.connect(world);
		} else gain.connect(world);
		const source = loop(c, buffer, JET.at, gain);
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			pan?.disconnect();
		};
		return { source, gain, pan };
	}

	/** Sends the intruder's voice to the graph once its loop plays, if it moved. */
	function speak(glide: number) {
		if (!ctx || !graph || !rates.has(INTRUDER) || intruderLevel === null) return;
		const targetRate = voice.rate ?? 1;
		if (
			voiced &&
			Math.abs(voice.gain - voiced.gain) < SETTLED &&
			Math.abs(voice.pan - voiced.pan) < SETTLED &&
			Math.abs(targetRate - (voiced.rate ?? 1)) < SETTLED
		)
			return;
		voiced = { ...voice, rate: targetRate };
		const t = ctx.currentTime;
		const set = (param: AudioParam | undefined | null, value: number, tau = glide) => {
			if (!param) return;
			if (tau > 0) param.setTargetAtTime(value, t, tau);
			else param.value = value;
		};
		set(graph.intruder.gain, voice.gain * intruderLevel);
		set(graph.pan?.pan, voice.pan);
		set(rate(INTRUDER), targetRate, glide > 0 ? DOPPLER_GLIDE : 0);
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
			'meltrandi_flight_loop.m4a': intruderAac,
			'battle_ambience_loop.ogg': battleOgg,
			'battle_ambience_loop.m4a': battleAac,
			'whoosh.ogg': whooshOgg,
			'whoosh.m4a': whooshAac,
			...(film ? filmFiles() : {})
		},
		lazyFiles: () => import('./lazySfxFiles').then((m) => m.lazySfxFiles()),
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
				intruderPan: graph.pan?.pan.value ?? 0,
				ambienceGain: graph.ambience.gain.value
			},
		level(layer) {
			if (!ctx || !graph) return null;
			const tap = layer ? graph[layer] : graph.master;
			let analyser = analysers.get(tap);
			if (!analyser) {
				analyser = ctx.createAnalyser();
				tap.connect(analyser);
				analysers.set(tap, analyser);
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
		catapults: () => kicks,
		indoors: () => (muffleOn ? indoors : null),
		inTunnel: () => inTunnelState,
		whooshes: () => ({ count: whooshes, gain: whooshGain }),
		...(film ? { film: () => film.plays() } : {}),
		holdPeak(layer) {
			if (!ctx || !graph || typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) {
				return Promise.resolve(false);
			}
			const c = ctx,
				key = layer ?? 'master',
				tap = graph[key];
			worklet ??= c.audioWorklet.addModule(
				URL.createObjectURL(new Blob([PEAK_PROCESSOR], { type: 'text/javascript' }))
			);
			const hold =
				holds.get(key) ??
				worklet
					.then(() => {
						const node = new AudioWorkletNode(c, 'robotech-peak');
						const from = c.currentTime;
						helds.set(key, { peak: 0, rms: 0, finite: true, from, to: from });
						node.port.onmessage = ({ data }: MessageEvent<HeldTotals>) => {
							helds.set(key, {
								peak: data.peak,
								rms: data.frames ? Math.sqrt(data.sumSquares / data.frames) : 0,
								finite: data.finite,
								from,
								to: from + data.frames / c.sampleRate
							});
						};
						// Pulled through a silent gain: a node that reaches no output is not run.
						const sink = c.createGain();
						sink.gain.value = 0;
						node.connect(sink);
						sink.connect(c.destination);
						tap.connect(node);
						return true;
					})
					.catch(() => false);
			holds.set(key, hold);
			return hold;
		},
		heldPeak(layer) {
			const held = helds.get(layer ?? 'master');
			return held ? { ...held, kickAt } : null;
		}
	});

	doc.addEventListener('visibilitychange', () => {
		if (!ctx) return;
		void (doc.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
	});

	return {
		film: film ?? silentFilm,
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
			levels(0.02);
		},
		hush(value) {
			if (value === hushed) return;
			hushed = value;
			for (const g of [graph?.master, hers])
				if (ctx)
					g?.gain.setTargetAtTime(
						masterLevel(muted, hushed || covered),
						ctx.currentTime,
						MIA_HUSH_TAU
					);
			// Up exactly as the master goes down, so the two always add up to the song.
			if (ctx) songPast?.gain.setTargetAtTime(hushed ? 1 : 0, ctx.currentTime, MIA_HUSH_TAU);
		},
		cover(value) {
			if (value === covered) return;
			covered = value;
			levels(MIA_HUSH_TAU);
		},
		async loaded() {
			await Promise.allSettled(coming);
		},
		update(target, dtMs, lit = true) {
			thrust = stepThrust(thrust, target, dtMs, SPOOL_SECONDS);
			// Snapped home at the end, so shut down is silence, not a whisper.
			const on = lit ? 1 : 0;
			running = stepThrust(running, on, dtMs, SPOOL_SECONDS);
			if (Math.abs(running - on) < SETTLED) running = on;
			if (!(Math.abs(thrust - applied) < SETTLED) || running !== ran) apply(GLIDE);
		},
		ambience(value) {
			if (value === ambienceOn) return;
			ambienceOn = value;
			if (!ctx || !graph || ambienceLevel === null) return;
			if (!ambienceOn) {
				graph.ambience.gain.setTargetAtTime(0, ctx.currentTime, AMBIENCE_FADE_OUT_S / 3);
			} else if (ambienceReady) {
				graph.ambience.gain.setTargetAtTime(
					AMBIENCE_GAIN * ambienceLevel,
					ctx.currentTime,
					AMBIENCE_FADE_IN_S / 3
				);
			}
		},
		intruder(next) {
			voice = next;
			speak(INTRUDER_GLIDE);
		},
		mates: (engines) => matesTo(engines),
		flyby() {
			if (whooshLevel !== null) playWhoosh(FLYBY_WHOOSH.gain, FLYBY_WHOOSH.rate);
		},
		doors() {
			// Not worth catching up: a door sound that comes late is worse than none.
			if (!ctx || !graph || !kick) return;
			const source = ctx.createBufferSource();
			source.buffer = kick;
			source.playbackRate.value = DOORS_RATE;
			// Its own fader, so a restart can let it go without touching the catapult's.
			const fade = ctx.createGain();
			fade.gain.value = 1;
			source.connect(fade);
			fade.connect(graph.catapult);
			const playing = { source, fade };
			doorSound = playing;
			source.onended = () => {
				source.disconnect();
				fade.disconnect();
				if (doorSound === playing) doorSound = null;
			};
			source.start(ctx.currentTime, CATAPULT_OFFSET);
		},
		stopDoors() {
			if (!ctx || !doorSound) return;
			const t = ctx.currentTime;
			doorSound.fade.gain.setTargetAtTime(0, t, 0.03);
			doorSound.source.stop(t + 0.15);
			doorSound = null;
		},
		missileLaunch() {
			// Like a fly-by's whoosh: one that comes late is worse than none.
			if (!ctx || !graph || !rush || whooshLevel === null || ctx.state !== 'running') return;
			const t = ctx.currentTime;
			const level = ctx.createGain();
			level.gain.value = LAUNCH_GAIN;
			level.connect(graph.whoosh);
			let playing = LAUNCH_LAYERS.length;
			for (const layer of LAUNCH_LAYERS) {
				const source = ctx.createBufferSource();
				source.buffer = rush;
				source.playbackRate.value = layer.rate;
				source.connect(level);
				source.onended = () => {
					source.disconnect();
					if (--playing <= 0) level.disconnect();
				};
				source.start(t + layer.at);
				whooshes++;
			}
			whooshGain = LAUNCH_GAIN * whooshLevel;
		},
		glint() {
			// Synthesised, no file. Late is worse than none, so only a running context plays it.
			if (!ctx || !graph || ctx.state !== 'running') return;
			const t = ctx.currentTime;
			const end = t + GLINT_SOUND.seconds;
			const osc = ctx.createOscillator();
			osc.type = 'sine';
			osc.frequency.setValueAtTime(GLINT_SOUND.fromHz, t);
			osc.frequency.exponentialRampToValueAtTime(GLINT_SOUND.toHz, t + GLINT_SOUND.sweep);
			const gain = ctx.createGain();
			gain.gain.setValueAtTime(0, t);
			gain.gain.linearRampToValueAtTime(GLINT_SOUND.gain, t + 0.006);
			gain.gain.exponentialRampToValueAtTime(0.0005, end);
			osc.connect(gain);
			gain.connect(graph.master);
			osc.onended = () => {
				osc.disconnect();
				gain.disconnect();
			};
			osc.start(t);
			osc.stop(end + 0.02);
		},
		bus() {
			if (!ctx || !graph) return null;
			const out = tunnelBus?.input ?? graph.master;
			const base = {
				...{ ctx, out },
				...(own ? { own } : {}),
				...(hers ? { voice: hers } : {}),
				...(lastWord ? { lastWord } : {}),
				...(song ? { song } : {})
			};
			return walls ? { ...base, outside: walls.input, thump: walls.thump } : base;
		},
		duck: (level) => ducked?.to(level),
		muffle(value) {
			if (!muffleOn || value === indoors) return;
			indoors = value;
			walls?.set(indoors);
		},
		tunnel(value) {
			if (value === inTunnelState) return;
			inTunnelState = value;
			tunnelBus?.set(inTunnelState);
		},
		lockTone(state, dtMs) {
			const step = stepPips(pips, state, dtMs);
			pips = step.clock;
			if (!step.pip || state === 'off') return;
			pip(state, 0);
		},
		warnTone(on, dtMs) {
			const step = stepPips(warnPips, on ? 'locked' : 'off', dtMs);
			warnPips = step.clock;
			if (step.pip && on) pip('locked', 0);
		},
		acquireTick() {
			pip('seeking', 0);
			pip('locked', ACQUIRE_PIP_GAP_S);
		},
		catapult() {
			if (!ctx || !graph) return;
			// Decoding starts at the launch press, a whole deck beat before the
			// stroke; on a slow device it may still be going, so the kick waits.
			if (!kick) pendingKick = ctx.currentTime;
			else playKick(0);
		}
	};
}
