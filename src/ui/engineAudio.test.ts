import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	ACQUIRE_PIP_GAP_S,
	createEngineAudio,
	type AudioProbe,
	type EngineAudioDeps
} from './engineAudio';
// The tunnel bus (#2225, standard) adds gains and a delay to every graph, so only its own
// tests build the real one; the rest keep the graph the engine's, with the bus a pass-through.
const tunnelBusReal = vi.hoisted(() => ({ on: false }));
vi.mock('./tunnelAudio', async (importActual) => {
	const actual = await importActual<typeof import('./tunnelAudio')>();
	return {
		...actual,
		createTunnelBus: (ctx: BaseAudioContext, out: AudioNode) =>
			tunnelBusReal.on ? actual.createTunnelBus(ctx, out) : { input: out, set: () => {} }
	};
});
import { LOCK_TONE } from '../core/audio/missile';
import { BURNER_GAIN, engineMix } from '../core/audio/engine';
import { AIRBORNE_FADE_MS, INTRUDER_GAIN } from '../core/audio/intruder';
import { SPOOL_SECONDS, stepThrust } from '../core/exhaust/plume';
import loops from '../../assets/audio/sfx/loops.json';
import { CATAPULT_GAIN, CATAPULT_OFFSET, DOORS_RATE } from '../core/audio/catapult';
import { ALARM_PLAYS } from '../core/audio/film';
import { MIA_HUSH_TAU } from '../core/audio/miaHush';
import { MUFFLE, MUFFLE_TAU, muffleMix } from '../core/audio/muffle';
import { AMBIENCE_GAIN, AMBIENCE_LOWPASS_HZ, FLYBY_GAIN } from '../core/audio/ambience';

/** An AudioParam that remembers where it was last told to go. */
class FakeParam {
	value = 0;
	target: number | null = null;
	tau: number | null = null;
	setTargetAtTime(target: number, ...rest: [number?, number?]) {
		this.target = target;
		this.tau = rest[1] ?? null;
	}
	/** setValueAtTime and linearRampToValueAtTime, in order: [kind, value, when]. */
	events: [string, number, number][] = [];
	setValueAtTime(value: number, when: number) {
		this.events.push(['set', value, when]);
	}
	linearRampToValueAtTime(value: number, when: number) {
		this.events.push(['ramp', value, when]);
	}
	exponentialRampToValueAtTime(value: number, when: number) {
		this.events.push(['exp', value, when]);
	}
}
class FakeNode {
	connected: unknown[] = [];
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
}
class FakeGain extends FakeNode {
	gain = new FakeParam();
	disconnected = false;
	disconnect() {
		this.disconnected = true;
	}
}
class FakeSource extends FakeNode {
	buffer: unknown = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	playbackRate = new FakeParam();
	started: [number, number] | null = null;
	start(when: number, offset: number) {
		this.started = [when, offset];
	}
	onended: (() => void) | null = null;
	stoppedAt: number | null = null;
	stop(when = 0) {
		this.stoppedAt = when;
	}
	disconnected = false;
	disconnect() {
		this.disconnected = true;
	}
}
class FakePanner extends FakeNode {
	pan = new FakeParam();
	disconnected = false;
	disconnect() {
		this.disconnected = true;
	}
}
class FakeOscillator extends FakeNode {
	type = '';
	frequency = new FakeParam();
	started: number | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(when: number) {
		this.started = when;
	}
	stop(when: number) {
		this.stoppedAt = when;
	}
	disconnect() {}
}
class FakeFilter extends FakeNode {
	type = '';
	frequency = new FakeParam();
	Q = new FakeParam();
	gain = new FakeParam();
}
class FakeDelay extends FakeNode {
	delayTime = new FakeParam();
}
class FakeAnalyser extends FakeNode {
	fftSize = 2048;
	samples: number[] = [];
	getFloatTimeDomainData(out: Float32Array) {
		out.fill(0);
		out.set(this.samples.slice(0, out.length));
	}
}
class FakeContext {
	static made: FakeContext[] = [];
	state = 'suspended';
	currentTime = 0;
	destination = new FakeNode();
	gains: FakeGain[] = [];
	sources: FakeSource[] = [];
	resumes = 0;
	sampleRate = 48_000;
	/** Absent unless a test gives the context worklets. */
	audioWorklet?: { modules: string[]; addModule(url: string): Promise<void> };
	constructor() {
		FakeContext.made.push(this);
	}
	createGain() {
		const g = new FakeGain();
		this.gains.push(g);
		return g;
	}
	panners: FakePanner[] = [];
	createStereoPanner() {
		const p = new FakePanner();
		this.panners.push(p);
		return p;
	}
	oscillators: FakeOscillator[] = [];
	createOscillator() {
		const o = new FakeOscillator();
		this.oscillators.push(o);
		return o;
	}
	filters: FakeFilter[] = [];
	createBiquadFilter() {
		const f = new FakeFilter();
		this.filters.push(f);
		return f;
	}
	delays: FakeDelay[] = [];
	createDelay() {
		const d = new FakeDelay();
		this.delays.push(d);
		return d;
	}
	analysers: FakeAnalyser[] = [];
	createAnalyser() {
		const a = new FakeAnalyser();
		this.analysers.push(a);
		return a;
	}
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	/** Tags in the loaded data this context's decoder refuses, e.g. '.ogg'. */
	static refuse: string[] = [];
	decodeAudioData(data: { url?: string }) {
		return FakeContext.refuse.some((tag) => data.url?.includes(tag))
			? Promise.reject(new DOMException('Unable to decode audio data', 'EncodingError'))
			: Promise.resolve({ data, duration: 1.48 });
	}
	resume() {
		this.resumes++;
		this.state = 'running';
		return Promise.resolve();
	}
	suspend() {
		this.state = 'suspended';
		return Promise.resolve();
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Stands in for AudioWorkletNode: what it was made with, and its port. */
class FakeWorkletNode extends FakeNode {
	static made: FakeWorkletNode[] = [];
	port: { onmessage: ((event: { data: unknown }) => void) | null } = { onmessage: null };
	constructor(
		readonly context: FakeContext,
		readonly name: string
	) {
		super();
		FakeWorkletNode.made.push(this);
	}
}

/**
 * The battle ambience and the whoosh (#228) are kept out of the engine's tests,
 * so those stay about the engine; their own tests pass `space: true`.
 */
function setup(
	search = '',
	overrides: Partial<EngineAudioDeps> = {},
	space = false,
	/** Boot with the link as given, muffle and all, as the game would. */
	asShipped = false
) {
	FakeContext.made = [];
	FakeContext.refuse = [];
	const loaded: string[] = [];
	let probe: AudioProbe | null = null;
	const doc = Object.assign(new EventTarget(), { hidden: false });
	const deps: EngineAudioDeps = {
		createContext: () => new FakeContext() as unknown as AudioContext,
		load: (url) => {
			loaded.push(url);
			return Promise.resolve(Object.assign(new ArrayBuffer(8), { url }));
		},
		ogg: true,
		doc,
		expose: (p) => (probe = p),
		...overrides
	};
	// David's film clips (#310) have their own tests (filmAudio.test.ts). The
	// muffle's outside bus (#719, standard since #919) is kept out too unless the
	// test names it, so the graph stays the engine's; its own tests say `muffle=`.
	const muffle = /[?&]muffle=/.test(search) || asShipped ? '' : 'muffle=off&';
	const quiet = space
		? `${search || '?'}${search ? '&' : ''}${muffle}film=off`
		: `${search || '?'}${search ? '&' : ''}${muffle}ambience=off&whoosh=off&film=off`;
	const audio = createEngineAudio(quiet, deps, { footsteps: true });
	const ctx = () => FakeContext.made[0]!;
	/** [master, jet, burner, intruder]: the order the graph is built in. */
	const nodes = () => {
		const [master, jet, burner, intruder] = ctx().gains;
		const sources = ctx().sources;
		const playing = (to: FakeGain) =>
			sources.find(
				(s) =>
					s.connected.includes(to) ||
					s.connected.some((n) => (n as FakeNode).connected?.includes(to))
			);
		return {
			master: master!,
			jet: jet!,
			burner: burner!,
			intruder: intruder!,
			pan: ctx().panners[0]!,
			jetSource: playing(jet!),
			burnerSource: playing(burner!),
			intruderSource: sources.find((s) => s.connected.includes(intruder!))
		};
	};
	return { audio, ctx, nodes, loaded, doc, probe: () => probe! };
}

describe('createEngineAudio', () => {
	afterEach(() => vi.restoreAllMocks());

	it('fetches at once but makes no AudioContext before the first gesture, and only one after', () => {
		const { audio, loaded } = setup();
		expect(loaded).toHaveLength(4);
		expect(FakeContext.made).toHaveLength(0);
		audio.resume();
		audio.resume();
		expect(FakeContext.made).toHaveLength(1);
	});

	it('asks for a playback audio session inside the gesture, before the AudioContext, once (#116)', () => {
		const calls: string[] = [];
		const { audio } = setup('', {
			preparePlayback: () => calls.push(`session with ${FakeContext.made.length} contexts`),
			createContext: () => {
				calls.push('context');
				return new FakeContext() as unknown as AudioContext;
			}
		});
		expect(calls).toEqual([]);
		audio.resume();
		audio.resume();
		expect(calls).toEqual(['session with 0 contexts', 'context']);
	});

	it('still makes the AudioContext when asking for the session throws (#116)', () => {
		const { audio } = setup('', {
			preparePlayback: () => {
				throw new Error('no session');
			}
		});
		expect(() => audio.resume()).not.toThrow();
		expect(FakeContext.made).toHaveLength(1);
	});

	it('picks Vorbis where the browser plays it and AAC where it does not', () => {
		expect(setup('', { ogg: true }).loaded.every((u) => u.includes('.ogg'))).toBe(true);
		expect(setup('', { ogg: false }).loaded.every((u) => u.includes('.m4a'))).toBe(true);
	});

	it('loops both layers between the guarded loop points, starting at the loop start', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		const { jetSource, burnerSource, jet, burner } = nodes();
		expect(jetSource!.loop).toBe(true);
		expect([jetSource!.loopStart, jetSource!.loopEnd]).toEqual([
			loops.jet_engine_loop.start,
			loops.jet_engine_loop.end
		]);
		expect(jetSource!.started).toEqual([0, loops.jet_engine_loop.start]);
		expect(burnerSource!.loopEnd).toBe(loops.afterburner_loop.end);
		expect(jetSource!.connected).toEqual([jet]);
		expect(burnerSource!.connected).toEqual([burner]);
	});

	it('eases thrust exactly as the plume does, then sets the mix from it', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		audio.update(1, 16);
		const eased = stepThrust(0, 1, 16, SPOOL_SECONDS);
		const { jet, jetSource } = nodes();
		expect(jet.gain.target).toBeCloseTo(engineMix(eased).jetGain);
		expect(jetSource!.playbackRate.target).toBeCloseTo(engineMix(eased).jetRate);
	});

	it('lights the afterburner layer only at boost thrust', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		for (let i = 0; i < 200; i++) audio.update(0.75, 16);
		expect(nodes().burner.gain.target).toBe(0);
		for (let i = 0; i < 200; i++) audio.update(1, 16);
		expect(nodes().burner.gain.target).toBeCloseTo(BURNER_GAIN, 3);
	});

	it('falls silent while the engines are shut down, and spools back up when lit (#730)', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		for (let i = 0; i < 200; i++) audio.update(0, 16, false);
		expect(nodes().jet.gain.target).toBe(0);
		expect(nodes().burner.gain.target).toBe(0);
		// Lit at idle: the note comes back to idle's level.
		for (let i = 0; i < 200; i++) audio.update(0, 16);
		expect(nodes().jet.gain.target).toBeCloseTo(engineMix(0).jetGain, 4);
		expect(engineMix(0).jetGain).toBeGreaterThan(0);
	});

	it('tracks thrust before the first gesture, so the sound starts where the plume already is', async () => {
		const { audio, nodes } = setup();
		for (let i = 0; i < 200; i++) audio.update(1, 16);
		audio.resume();
		await settle();
		// Set outright as the loops start, not glided up from idle.
		expect(nodes().jetSource!.playbackRate.value).toBeCloseTo(engineMix(1).jetRate, 3);
	});

	it('sets no params while the thrust holds steady', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		for (let i = 0; i < 600; i++) audio.update(0.5, 16);
		const { jet } = nodes();
		const calls = vi.spyOn(jet.gain, 'setTargetAtTime');
		for (let i = 0; i < 60; i++) audio.update(0.5, 16);
		expect(calls).not.toHaveBeenCalled();
		audio.update(1, 16);
		expect(calls).toHaveBeenCalledTimes(1);
	});

	it('mutes and unmutes through the master gain, even when muted before it exists', async () => {
		const { audio, nodes } = setup();
		audio.setMuted(true);
		audio.resume();
		await settle();
		expect(nodes().master.gain.value).toBe(0);
		audio.setMuted(false);
		expect(nodes().master.gain.target).toBe(1);
		audio.setMuted(true);
		expect(nodes().master.gain.target).toBe(0);
	});

	it('suspends while the tab is hidden and resumes when it is back', () => {
		const { audio, ctx, doc } = setup();
		audio.resume();
		doc.hidden = true;
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(ctx().state).toBe('suspended');
		doc.hidden = false;
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(ctx().state).toBe('running');
	});

	it('does nothing at all with ?engine=off&intruder=off', () => {
		const { audio, loaded } = setup('?engine=off&intruder=off');
		audio.resume();
		audio.update(1, 16);
		audio.setMuted(true);
		expect(loaded).toHaveLength(0);
		expect(FakeContext.made).toHaveLength(0);
	});

	it('scales the mix by ?engine=<dB>', async () => {
		const { audio, nodes } = setup('?engine=-6');
		audio.resume();
		await settle();
		expect(nodes().jet.gain.value).toBeCloseTo(engineMix(0, 10 ** (-6 / 20)).jetGain);
	});

	it('stays silent, never throws, when the browser refuses to make an AudioContext (#102 review)', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio } = setup('', {
			createContext: () => {
				throw new DOMException('blocked', 'NotSupportedError');
			}
		});
		expect(() => audio.resume()).not.toThrow();
		expect(() => audio.resume()).not.toThrow();
		expect(() => audio.setMuted(true)).not.toThrow();
		expect(() => audio.update(1, 16)).not.toThrow();
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('warns and stays silent, never throws, when a file will not load', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio, ctx } = setup('', { load: () => Promise.reject(new Error('404')) });
		audio.resume();
		await settle();
		expect(ctx().sources).toHaveLength(0);
		expect(warn).toHaveBeenCalled();
		expect(() => audio.update(1, 16)).not.toThrow();
	});

	it('falls back to the other codec when the browser will not decode the one it said it plays (#102 review)', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio, ctx, loaded, probe } = setup('', { ogg: true });
		FakeContext.refuse = ['.ogg'];
		audio.resume();
		await settle();
		expect(loaded.filter((u) => u.includes('.m4a'))).toHaveLength(4);
		expect(ctx().sources).toHaveLength(3);
		expect(probe().codec()).toBe('aac');
		expect(warn).not.toHaveBeenCalled();
	});

	it('warns once and stays silent when neither codec decodes', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio, ctx, probe } = setup('', { ogg: false });
		FakeContext.refuse = ['.ogg', '.m4a'];
		audio.resume();
		await settle();
		expect(ctx().sources).toHaveLength(0);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(probe().codec()).toBeNull();
	});
});

describe('the intruder glint shing (#268)', () => {
	it('is silent before the launch press', () => {
		const { audio, ctx } = setup();
		audio.glint();
		expect(ctx()).toBeUndefined();
	});
	it('is a sine sweep up through the master, about 1.2 s, so the mute silences it', async () => {
		const { audio, ctx, nodes } = setup();
		audio.resume();
		await settle();
		audio.glint();
		const [osc] = ctx().oscillators.slice(-1);
		expect(osc!.type).toBe('sine');
		const sweep = osc!.frequency.events;
		expect(sweep[1]![0]).toBe('exp');
		expect(sweep[1]![1]).toBeGreaterThan(sweep[0]![1]);
		expect(osc!.stoppedAt! - osc!.started!).toBeGreaterThan(1.1);
		const shing = ctx().gains.slice(-1)[0]!;
		expect(shing.connected).toContain(nodes().master);
		// A 6 ms attack from silence.
		expect(shing.gain.events[1]![0]).toBe('ramp');
		expect(shing.gain.events[1]![2]).toBeLessThan(0.01);
	});
});

describe('the catapult (#168)', () => {
	afterEach(() => vi.restoreAllMocks());

	/** The sources the catapult started: the only ones that do not loop. */
	const shots = (ctx: FakeContext) => ctx.sources.filter((s) => !s.loop);

	it('loads with the engine, in the codec the engine plays', () => {
		const vorbis = setup('', { ogg: true }).loaded.filter((u) => u.includes('catapult'));
		expect(vorbis).toHaveLength(1);
		expect(vorbis[0]).toContain('.ogg');
		const aac = setup('', { ogg: false }).loaded.filter((u) => u.includes('catapult'));
		expect(aac).toHaveLength(1);
		expect(aac[0]).toContain('.m4a');
	});

	it('plays once per call, whole, from just short of its hit, through its gain into the master', async () => {
		const { audio, ctx, nodes, probe } = setup();
		audio.resume();
		await settle();
		expect(shots(ctx())).toHaveLength(0);
		ctx().currentTime = 4.2;
		audio.catapult();
		const [shot] = shots(ctx());
		expect(shots(ctx())).toHaveLength(1);
		expect(shot!.started).toEqual([4.2, CATAPULT_OFFSET]);
		const gain = shot!.connected[0] as FakeGain;
		expect(gain.gain.value).toBeCloseTo(CATAPULT_GAIN);
		expect(gain.connected).toEqual([nodes().master]);
		expect(probe().catapults()).toBe(1);
	});

	it('plays again on the next launch: a replay', async () => {
		const { audio, ctx, probe } = setup();
		audio.resume();
		await settle();
		audio.catapult();
		audio.catapult();
		expect(shots(ctx())).toHaveLength(2);
		expect(probe().catapults()).toBe(2);
	});

	it('is silent, and never throws, before the launch press', async () => {
		const { audio, probe } = setup();
		expect(() => audio.catapult()).not.toThrow();
		audio.resume();
		await settle();
		expect(probe().catapults()).toBe(0);
	});

	it('plays a kick that came before its decode as soon as it decodes, caught up to the stroke', async () => {
		const { audio, ctx, probe } = setup();
		audio.resume();
		ctx().currentTime = 4;
		audio.catapult();
		expect(probe().catapults()).toBe(0);
		ctx().currentTime = 4.3;
		await settle();
		expect(probe().catapults()).toBe(1);
		const [shot] = shots(ctx());
		expect(shot!.started![0]).toBe(4.3);
		expect(shot!.started![1]).toBeCloseTo(CATAPULT_OFFSET + 0.3, 9);
	});

	it('drops a kick whose sound would be over by the time it decodes', async () => {
		const { audio, ctx, probe } = setup();
		audio.resume();
		ctx().currentTime = 4;
		audio.catapult();
		ctx().currentTime = 6;
		await settle();
		expect(probe().catapults()).toBe(0);
	});

	it('lets each finished kick go: disconnected when it ends', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.catapult();
		const [shot] = shots(ctx());
		expect(shot!.disconnected).toBe(false);
		shot!.onended!();
		expect(shot!.disconnected).toBe(true);
	});

	it('is trimmed by ?engine=<dB> and silenced, never loaded, by ?engine=off', async () => {
		const trimmed = setup('?engine=-6');
		trimmed.audio.resume();
		await settle();
		trimmed.audio.catapult();
		const gain = shots(trimmed.ctx())[0]!.connected[0] as FakeGain;
		expect(gain.gain.value).toBeCloseTo(CATAPULT_GAIN * 10 ** (-6 / 20));

		const off = setup('?engine=off');
		expect(off.loaded.some((u) => u.includes('catapult'))).toBe(false);
		off.audio.resume();
		await settle();
		off.audio.catapult();
		expect(shots(off.ctx())).toHaveLength(0);
	});

	it('leaves the loops playing when it will not decode', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio, ctx } = setup();
		FakeContext.refuse = ['catapult'];
		audio.resume();
		await settle();
		expect(ctx().sources).toHaveLength(3);
		expect(() => audio.catapult()).not.toThrow();
		expect(ctx().sources).toHaveLength(3);
		expect(String(warn.mock.calls[0]![0])).toContain('catapult');
	});
});

describe('the doors shutting (#200)', () => {
	const shots = (ctx: FakeContext) => ctx.sources.filter((s) => !s.loop);

	it('plays the catapult’s hit slowed down, through its gain, without counting as a launch', async () => {
		const { audio, ctx, nodes, probe } = setup();
		audio.resume();
		await settle();
		ctx().currentTime = 9;
		audio.doors();
		const [shot] = shots(ctx());
		expect(shots(ctx())).toHaveLength(1);
		expect(shot!.started).toEqual([9, CATAPULT_OFFSET]);
		expect(shot!.playbackRate.value).toBe(DOORS_RATE);
		expect(DOORS_RATE).toBeLessThan(1);
		const fade = shot!.connected[0] as FakeGain;
		const gain = fade.connected[0] as FakeGain;
		expect(gain.connected).toEqual([nodes().master]);
		expect(probe().catapults()).toBe(0);
	});

	it('fades out and stops when the run restarts, so it does not play on into the next (#234 review)', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		ctx().currentTime = 9;
		audio.doors();
		const [shot] = shots(ctx());
		ctx().currentTime = 9.5;
		audio.stopDoors();
		const fade = shot!.connected[0] as FakeGain;
		expect(fade.gain.target).toBe(0);
		expect(shot!.stoppedAt).not.toBeNull();
		expect(shot!.stoppedAt!).toBeGreaterThanOrEqual(9.5);
		expect(shot!.stoppedAt!).toBeLessThan(9.8);
		expect(() => audio.stopDoors()).not.toThrow();
	});

	it('is silent, and never throws, before the sound has decoded or with the engine off', async () => {
		const { audio, ctx } = setup();
		expect(() => audio.doors()).not.toThrow();
		audio.resume();
		audio.doors();
		await settle();
		expect(shots(ctx())).toHaveLength(0);
		const off = setup('?engine=off');
		off.audio.resume();
		await settle();
		expect(() => off.audio.doors()).not.toThrow();
	});
});

describe('the audio probe (#109)', () => {
	it('lists every encoded file, whichever codec plays', () => {
		const { probe } = setup('', { ogg: false });
		const files = probe().files;
		expect(Object.keys(files).sort()).toEqual(
			[
				'afterburner_loop.m4a',
				'afterburner_loop.ogg',
				'catapult.m4a',
				'catapult.ogg',
				'jet_engine_loop.m4a',
				'jet_engine_loop.ogg',
				'meltrandi_flight_loop.m4a',
				'meltrandi_flight_loop.ogg',
				'battle_ambience_loop.m4a',
				'battle_ambience_loop.ogg',
				'whoosh.m4a',
				'whoosh.ogg'
			].sort()
		);
		const names = new Set(Object.keys(files).map((f) => f.replace(/\.[^.]+$/, '')));
		names.delete('catapult');
		names.delete('whoosh');
		// The city's bed (#225) is loaded by ui/cityAudio, Earth's bed (#3689)
		// by ui/earthBedAudio, the car alarms (#430) by ui/carAlarmAudio, the
		// trams' run (#1016) by ui/tramAudio, the driven car's idle (#810) by
		// ui/driveAudio, the fires (#3452) by ui/fireAudio and the sandstorm's
		// wind (#3464) by ui/windAudio, not the engine.
		// The Cyclone armour's glide (#3449) is loaded by ui/armourJetsAudio,
		// Earth's pour loop (#3457) by ui/earthCellAudio, and Earth's salvage
		// loops (#3465) by ui/scrapAudio. The Battloid's engine and the Shock
		// Trooper's digging (#3956) are loaded by ui/invidMomentAudio, and the
		// Cyclone's own engine (#4284) by ui/cycloneEngineAudio.
		const engine = Object.keys(loops).filter(
			(n) =>
				n !== 'city_ambiance_loop' &&
				n !== 'earth_ambiance_loop' &&
				n !== 'monorail_movement_loop' &&
				n !== 'earth_armour_jets_loop' &&
				n !== 'fire_crackle_loop' &&
				n !== 'earth_pour_loop' &&
				n !== 'earth_storm_loop' &&
				n !== 'earth_battloid_engine_loop' &&
				n !== 'earth_trooper_dig_loop' &&
				!n.startsWith('cyclone_') &&
				!n.startsWith('earth_salvage_loop_') &&
				!n.startsWith('car_alarm_') &&
				!n.endsWith('_idling_loop')
		);
		expect(engine.sort()).toEqual([...names].sort());
	});

	it('reports no context, no codec and no level before the launch gesture', () => {
		const { probe } = setup();
		expect(probe().state()).toBe('none');
		expect(probe().codec()).toBeNull();
		expect(probe().params()).toBeNull();
		expect(probe().level()).toBeNull();
	});

	it('reports the context state, the codec playing and the live mix after it', async () => {
		const { audio, probe } = setup();
		audio.resume();
		await settle();
		expect(probe().state()).toBe('running');
		expect(probe().codec()).toBe('ogg');
		expect(probe().params()).toEqual({
			master: 1,
			jetGain: engineMix(0).jetGain,
			jetRate: engineMix(0).jetRate,
			burnerGain: 0,
			burnerRate: engineMix(0).burnerRate,
			intruderGain: 0,
			intruderPan: 0,
			ambienceGain: 0
		});
	});

	it('taps the master bus, after the mute, with one analyser made on first read', async () => {
		const { audio, ctx, nodes, probe } = setup();
		audio.resume();
		await settle();
		expect(ctx().analysers).toHaveLength(0);
		probe().level();
		probe().level();
		expect(ctx().analysers).toHaveLength(1);
		expect(nodes().master.connected).toContain(ctx().analysers[0]);
	});

	describe('peak hold on the audio thread (#168 review)', () => {
		afterEach(() => {
			vi.unstubAllGlobals();
			FakeWorkletNode.made = [];
		});

		async function armed() {
			vi.stubGlobal('AudioWorkletNode', FakeWorkletNode);
			const made = setup();
			made.audio.resume();
			await settle();
			const ctx = made.ctx();
			ctx.audioWorklet = {
				modules: [],
				addModule(url) {
					this.modules.push(url);
					return Promise.resolve();
				}
			};
			ctx.currentTime = 2;
			const ok = await made.probe().holdPeak();
			return { ...made, ok, node: FakeWorkletNode.made[0]! };
		}

		it('is null until armed, and reports nothing before the first block', async () => {
			const { probe, ok } = await armed();
			expect(ok).toBe(true);
			expect(probe().heldPeak()).toEqual({
				peak: 0,
				rms: 0,
				finite: true,
				from: 2,
				to: 2,
				kickAt: null
			});
			expect(setup().probe().heldPeak()).toBeNull();
		});

		it('taps the master bus through a worklet that is pulled by a silent path', async () => {
			const { ctx, nodes, node } = await armed();
			expect(ctx().audioWorklet!.modules).toHaveLength(1);
			expect(node.name).toBe('robotech-peak');
			expect(nodes().master.connected).toContain(node);
			const sink = node.connected[0] as FakeGain;
			expect(sink.gain.value).toBe(0);
			expect(sink.connected).toEqual([ctx().destination]);
		});

		it('holds what the audio thread reports, and when the kick started, in context time', async () => {
			const { audio, ctx, probe, node } = await armed();
			ctx().currentTime = 6;
			audio.catapult();
			node.port.onmessage!({ data: { peak: 0.4, sumSquares: 48, frames: 4800, finite: true } });
			expect(probe().heldPeak()).toEqual({
				peak: 0.4,
				rms: Math.sqrt(48 / 4800),
				finite: true,
				from: 2,
				to: 2.1,
				kickAt: 6
			});
		});

		it("holds the whoosh's own tap apart from the master (#228 review)", async () => {
			const { ctx, probe, node } = await armed();
			ctx().currentTime = 3;
			expect(await probe().holdPeak('whoosh')).toBe(true);
			expect(await probe().holdPeak('whoosh')).toBe(true);
			expect(FakeWorkletNode.made).toHaveLength(2);
			expect(ctx().audioWorklet!.modules).toHaveLength(1);
			const tap = FakeWorkletNode.made[1]!;
			// The whoosh bus: the gain built after the ambience's (see 'space ambience').
			expect(ctx().gains[6]!.connected).toContain(tap);
			tap.port.onmessage!({ data: { peak: 0.2, sumSquares: 4, frames: 4800, finite: true } });
			expect(probe().heldPeak('whoosh')).toMatchObject({ peak: 0.2, from: 3, to: 3.1 });
			// The master's hold is its own.
			node.port.onmessage!({ data: { peak: 0.5, sumSquares: 1, frames: 480, finite: true } });
			expect(probe().heldPeak()).toMatchObject({ peak: 0.5 });
			expect(probe().heldPeak('whoosh')).toMatchObject({ peak: 0.2 });
		});

		it('arms once, and declines where the browser has no worklets', async () => {
			const { probe } = await armed();
			expect(await probe().holdPeak()).toBe(true);
			expect(FakeWorkletNode.made).toHaveLength(1);
			const plain = setup();
			plain.audio.resume();
			await settle();
			expect(await plain.probe().holdPeak()).toBe(false);
		});
	});

	it('measures peak and RMS of the latest window, and flags NaN', async () => {
		const { audio, ctx, probe } = setup();
		audio.resume();
		await settle();
		probe().level();
		const analyser = ctx().analysers[0]!;
		analyser.fftSize = 4;
		analyser.samples = [0.5, -0.5, 0.5, -1];
		expect(probe().level()).toEqual({ peak: 1, rms: Math.sqrt(1.75 / 4), finite: true });
		analyser.samples = [0, NaN, 0, 0];
		expect(probe().level()!.finite).toBe(false);
	});
});

describe('the intruder flight sound (#145)', () => {
	it('loops through its own gain and panner into the master, so mute covers it', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		const { intruderSource, intruder, pan, master } = nodes();
		expect(intruderSource!.loop).toBe(true);
		expect([intruderSource!.loopStart, intruderSource!.loopEnd]).toEqual([
			loops.meltrandi_flight_loop.start,
			loops.meltrandi_flight_loop.end
		]);
		expect(intruderSource!.connected).toEqual([intruder]);
		expect(intruder.connected).toEqual([pan]);
		expect(pan.connected).toEqual([master]);
	});

	it('starts silent, then glides to each voice it is given', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		expect(nodes().intruder.gain.value).toBe(0);
		audio.intruder({ gain: 0.4, pan: -0.3 });
		expect(nodes().intruder.gain.target).toBeCloseTo(0.4);
		expect(nodes().pan.pan.target).toBeCloseTo(-0.3);
	});

	it('holds a voice given before the loops start and sets it outright when they do', async () => {
		const { audio, nodes } = setup();
		audio.intruder({ gain: INTRUDER_GAIN, pan: 0.2 });
		audio.resume();
		await settle();
		expect(nodes().intruder.gain.value).toBeCloseTo(INTRUDER_GAIN);
		expect(nodes().pan.pan.value).toBeCloseTo(0.2);
	});

	it('sets no params while the voice holds', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		audio.intruder({ gain: 0.3, pan: 0 });
		const calls = vi.spyOn(nodes().intruder.gain, 'setTargetAtTime');
		const panCalls = vi.spyOn(nodes().pan.pan, 'setTargetAtTime');
		for (let i = 0; i < 10; i++) audio.intruder({ gain: 0.3, pan: 0 });
		expect(calls).not.toHaveBeenCalled();
		expect(panCalls).not.toHaveBeenCalled();
		audio.intruder({ gain: 0.3, pan: 0.5 });
		expect(panCalls).toHaveBeenCalledTimes(1);
	});

	it('fades take-off and landing over about 0.3 s, not a click (#1865)', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		const calls = vi.spyOn(nodes().intruder.gain, 'setTargetAtTime');
		audio.intruder({ gain: 0.4, pan: 0 });
		audio.intruder({ gain: 0, pan: 0 });
		for (const call of calls.mock.calls) {
			// Reaches 95% in three time constants.
			expect(call[2]! * 3 * 1000).toBeCloseTo(AIRBORNE_FADE_MS, 6);
		}
		expect(calls).toHaveBeenCalledTimes(2);
	});

	it('scales by ?intruder=<dB> and is never loaded with ?intruder=off', async () => {
		const trimmed = setup('?intruder=-6');
		trimmed.audio.resume();
		await settle();
		trimmed.audio.intruder({ gain: 0.5, pan: 0 });
		expect(trimmed.nodes().intruder.gain.target).toBeCloseTo(0.5 * 10 ** (-6 / 20));
		const off = setup('?intruder=off');
		expect(off.loaded.some((u) => u.includes('meltrandi'))).toBe(false);
		off.audio.resume();
		await settle();
		expect(off.ctx().sources).toHaveLength(2);
	});

	it('leaves the engine playing when the intruder file will not decode in either codec', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio, ctx, nodes, probe } = setup();
		FakeContext.refuse = ['meltrandi'];
		audio.resume();
		await settle();
		await settle();
		const { jetSource, burnerSource, intruderSource } = nodes();
		expect(jetSource).toBeDefined();
		expect(burnerSource).toBeDefined();
		expect(intruderSource).toBeUndefined();
		expect(ctx().sources).toHaveLength(2);
		expect(probe().codec()).toBe('ogg');
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('meltrandi_flight_loop');
		expect(String(warn.mock.calls[0]![0])).not.toContain('jet_engine_loop');
		// A voice for a loop that is not there sets nothing and throws nothing.
		expect(() => audio.intruder({ gain: 0.5, pan: 0 })).not.toThrow();
		expect(nodes().intruder.gain.target).toBeNull();
	});

	it('still plays with the engine off', async () => {
		const { audio, ctx, loaded, nodes } = setup('?engine=off');
		expect(loaded).toHaveLength(1);
		audio.resume();
		await settle();
		expect(ctx().sources).toHaveLength(1);
		audio.update(1, 16);
		expect(nodes().jet.gain.value).toBe(0);
		audio.intruder({ gain: 0.5, pan: 0 });
		expect(nodes().intruder.gain.target).toBeCloseTo(0.5);
	});

	it('glides the intruder playbackRate with its Doppler rate (#2227)', async () => {
		const on = setup('');
		on.audio.resume();
		await settle();
		on.audio.intruder({ gain: 0.5, pan: 0, rate: 1.18 });
		expect(on.nodes().intruderSource!.playbackRate.target).toBeCloseTo(1.18);
		on.audio.intruder({ gain: 0.5, pan: 0, rate: 0.85 });
		expect(on.nodes().intruderSource!.playbackRate.target).toBeCloseTo(0.85);
	});

	it('reports its live gain and pan to the probe', async () => {
		const { audio, nodes, probe } = setup();
		audio.resume();
		await settle();
		nodes().intruder.gain.value = 0.25;
		nodes().pan.pan.value = -0.1;
		expect(probe().params()).toMatchObject({ intruderGain: 0.25, intruderPan: -0.1 });
	});
});

describe('space ambience (#228)', () => {
	afterEach(() => vi.restoreAllMocks());

	/** [master, jet, burner, intruder, catapult, ambience, whoosh bus], then one gain per whoosh. */
	const space = (search = '') => {
		const s = setup(search, {}, true);
		const gains = () => s.ctx().gains;
		return {
			...s,
			ambience: () => gains()[5]!,
			whooshBus: () => gains()[6]!,
			ambienceSource: () =>
				s.ctx().sources.find((src) => src.loopEnd === loops.battle_ambience_loop.end),
			whooshSources: () => s.ctx().sources.filter((src) => !src.loop)
		};
	};

	it('loads the battle and the whoosh with the engine, and neither with =off', () => {
		expect(space().loaded.filter((u) => /battle_ambience|whoosh/.test(u))).toHaveLength(2);
		expect(space('?ambience=off&whoosh=off').loaded).toHaveLength(4);
		const alone = space('?engine=off&intruder=off&whoosh=off');
		expect(alone.loaded).toHaveLength(1);
		expect(alone.loaded[0]).toContain('battle_ambience_loop');
	});

	it('starts the engine and the kick without waiting for the battle file (#228 review)', async () => {
		const { audio, nodes, probe } = setup(
			'',
			{
				load: (url) =>
					url.includes('battle_ambience_loop')
						? new Promise<ArrayBuffer>(() => {}) // a slow phone: never arrives
						: Promise.resolve(Object.assign(new ArrayBuffer(8), { url }))
			},
			true
		);
		audio.resume();
		await settle();
		audio.catapult();
		expect(nodes().jetSource!.playbackRate.value).toBeCloseTo(engineMix(0).jetRate);
		expect(probe().catapults()).toBe(1);
		expect(probe().codec()).toBe('ogg');
	});

	it('does nothing at all with every layer off', () => {
		const { audio, loaded } = space('?engine=off&intruder=off&ambience=off&whoosh=off');
		audio.resume();
		audio.flyby();
		expect(loaded).toHaveLength(0);
		expect(FakeContext.made).toHaveLength(0);
	});

	it('starts the battle only after the launch press, then fades it up through the low-pass', async () => {
		const { audio, ctx, ambience, ambienceSource, probe } = space();
		await settle();
		expect(FakeContext.made).toHaveLength(0);
		audio.resume();
		await settle();
		const source = ambienceSource()!;
		expect(source.loop).toBe(true);
		expect(source.started).toEqual([0, loops.battle_ambience_loop.start]);
		const filter = ctx().filters[0]!;
		expect(source.connected).toEqual([filter]);
		expect(filter.type).toBe('lowpass');
		expect(filter.frequency.value).toBe(AMBIENCE_LOWPASS_HZ);
		expect(filter.connected).toEqual([ambience()]);
		// Faded, not switched: it starts silent and heads for its level.
		expect(ambience().gain.value).toBe(0);
		expect(ambience().gain.target).toBeCloseTo(AMBIENCE_GAIN);
		// Through the master, so the one mute covers it.
		expect(ambience().connected).toContain(ctx().gains[0]);
		expect(probe().params()?.ambienceGain).toBe(0);
	});

	it('trims the battle by ?ambience=<dB>, and plays unfiltered where there is no BiquadFilterNode', async () => {
		const { audio, ambience } = space('?ambience=-6');
		audio.resume();
		await settle();
		expect(ambience().gain.target).toBeCloseTo(AMBIENCE_GAIN * 10 ** (-6 / 20));

		const bare = setup(
			'',
			{
				createContext: () => {
					const c = new FakeContext();
					(c as { createBiquadFilter?: unknown }).createBiquadFilter = undefined;
					return c as unknown as AudioContext;
				}
			},
			true
		);
		bare.audio.resume();
		await settle();
		const source = bare.ctx().sources.find((s) => s.loopEnd === loops.battle_ambience_loop.end);
		expect(source!.connected).toEqual([bare.ctx().gains[5]]);
	});

	it("whooshes once per fly-by (#1382), through the master, at FLYBY_GAIN and the clip's own rate", async () => {
		const { audio, ctx, whooshBus, whooshSources, probe } = space();
		audio.resume();
		await settle();
		audio.flyby();
		const shots = whooshSources();
		expect(shots).toHaveLength(1);
		expect(shots[0]!.playbackRate.value).toBe(1);
		const shot = shots[0]!.connected[0] as FakeGain;
		expect(shot.gain.value).toBeCloseTo(FLYBY_GAIN);
		expect(shot.connected).toEqual([whooshBus()]);
		expect(whooshBus().connected).toContain(ctx().gains[0]);
		expect(probe().whooshes()).toEqual({ count: 1, gain: FLYBY_GAIN });
		// Gone when it ends: nothing is left hanging on the bus.
		shots[0]!.onended!();
		expect(shots[0]!.disconnected).toBe(true);
		expect(shot.disconnected).toBe(true);
	});

	it('is silent before the launch press, and with ?whoosh=off', async () => {
		const before = space();
		before.audio.flyby();
		expect(FakeContext.made).toHaveLength(0);
		const off = space('?whoosh=off');
		off.audio.resume();
		await settle();
		off.audio.flyby();
		expect(off.whooshSources()).toHaveLength(0);
		expect(off.loaded.some((u) => u.includes('whoosh'))).toBe(false);
	});

	it('trims the whoosh by ?whoosh=<dB>', async () => {
		const { audio, probe } = space('?whoosh=-6');
		audio.resume();
		await settle();
		audio.flyby();
		expect(probe().whooshes().gain).toBeCloseTo(FLYBY_GAIN * 10 ** (-6 / 20));
	});

	it('taps the battle apart from the master for the audio check', async () => {
		const { audio, ctx, ambience, probe } = space();
		audio.resume();
		await settle();
		expect(probe().level('ambience')).toMatchObject({ peak: 0, finite: true });
		expect(ambience().connected).toContain(ctx().analysers[0]);
		probe().level('ambience');
		expect(ctx().analysers).toHaveLength(1);
	});

	it('fades the battle ambience out on wave endings and back in when resuming (#4395)', async () => {
		const { audio, ambience } = space();
		audio.resume();
		await settle();
		expect(ambience().gain.target).toBeCloseTo(AMBIENCE_GAIN);
		audio.ambience(false);
		expect(ambience().gain.target).toBe(0);
		audio.ambience(true);
		expect(ambience().gain.target).toBeCloseTo(AMBIENCE_GAIN);

		// Turned off before the loop decodes: stays silent until turned back on.
		const early = space();
		early.audio.ambience(false);
		early.audio.resume();
		await settle();
		expect(early.ambience().gain.target).toBeNull();
		early.audio.ambience(true);
		expect(early.ambience().gain.target).toBeCloseTo(AMBIENCE_GAIN);
	});
});

describe('the MIA hush (#637)', () => {
	it('glides the master, and every sound on its bus, to nothing in about 150 ms, and back', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		audio.hush(true);
		expect(nodes().master.gain.target).toBe(0);
		expect(nodes().master.gain.tau).toBeCloseTo(MIA_HUSH_TAU);
		audio.hush(false);
		expect(nodes().master.gain.target).toBe(1);
		expect(nodes().master.gain.tau).toBeCloseTo(MIA_HUSH_TAU);
	});

	it('hands the bus out as the master, so the city and the alarms are hushed with it', async () => {
		const { audio, nodes } = setup();
		audio.resume();
		await settle();
		expect(audio.bus()?.out).toBe(nodes().master);
	});

	it("leaves Minmei's song at its own level, for its slower fade, and still under the mute (#4287)", async () => {
		const { audio, ctx, nodes } = setup('?muffle=on', {}, true);
		audio.resume();
		await settle();
		const { own, song } = audio.bus()! as unknown as Record<string, FakeGain>;
		const past = ctx().gains.find((g) => song!.connected.includes(g) && g.connected.includes(own))!;
		expect(song!.connected).toEqual([audio.bus()!.out, past]);
		expect(past.gain.value).toBe(0);
		audio.hush(true);
		expect([nodes().master, past].map((g) => g.gain.target)).toEqual([0, 1]);
		expect(past.gain.tau).toBe(nodes().master.gain.tau);
		audio.hush(false);
		expect([nodes().master, past].map((g) => g.gain.target)).toEqual([1, 0]);
		audio.hush(true);
		audio.setMuted(true);
		expect(own!.gain.target).toBe(0);
	});

	it('keeps the mute: unhushed while muted stays silent, and a hush before the graph builds holds', async () => {
		const { audio, nodes } = setup();
		audio.hush(true);
		audio.resume();
		await settle();
		expect(nodes().master.gain.value).toBe(0);
		audio.setMuted(true);
		audio.hush(false);
		expect(nodes().master.gain.target).toBe(0);
		audio.setMuted(false);
		expect(nodes().master.gain.target).toBe(1);
	});

	it('plays the killing blow past the hush, on its own gain under the one mute', async () => {
		const { audio, ctx, nodes } = setup('?film=0', {}, false);
		audio.resume();
		await settle();
		await settle();
		ctx().currentTime = 4;
		audio.film.kill();
		const shot = ctx().sources.find((s) => s.started?.[0] === 4 && !s.loop);
		expect(shot).toBeDefined();
		const env = shot!.connected[0] as FakeGain;
		const own = env.connected[0] as FakeGain;
		expect(own).not.toBe(nodes().master);
		expect(audio.bus()?.own).toBe(own);
		// Beside the master, on the one fader both dip by (#4164).
		expect(own.connected).toEqual(nodes().master.connected);
		expect((own.connected[0] as FakeGain).connected).toEqual([ctx().destination]);
		expect(own.gain.value).toBe(1);
		audio.hush(true);
		expect(own.gain.target).toBeNull();
		audio.setMuted(true);
		expect(own.gain.target).toBe(0);
	});
});

describe('its files, for the loading card (#4500)', () => {
	it('are in once every one has landed or failed', async () => {
		const ends: (() => void)[] = [];
		const { audio } = setup('', {
			load: () =>
				new Promise((resolve, reject) =>
					ends.push(
						ends.length ? () => resolve(new ArrayBuffer(8)) : () => reject(new Error('404'))
					)
				)
		});
		let loaded = false;
		void audio.loaded().then(() => (loaded = true));
		const last = ends.pop()!;
		for (const end of ends) end();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(ends.length).toBeGreaterThan(0);
		expect(loaded).toBe(false);
		last();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(loaded).toBe(true);
	});
});

describe('the world covered (#3304)', () => {
	it('is silent from the first note where the graph is built under a cover, and back when it lifts', async () => {
		const { audio, nodes } = setup();
		audio.cover(true);
		audio.resume();
		await settle();
		expect(nodes().master.gain.value).toBe(0);
		audio.cover(false);
		expect(nodes().master.gain.target).toBe(1);
	});

	it('takes the killing blow with it, and never lifts the mute or the MIA hush', async () => {
		const { audio, ctx, nodes } = setup('?film=0', {}, false);
		audio.resume();
		await settle();
		await settle();
		ctx().currentTime = 4;
		audio.film.kill();
		const shot = ctx().sources.find((s) => s.started?.[0] === 4 && !s.loop);
		const own = (shot!.connected[0] as FakeGain).connected[0] as FakeGain;
		audio.cover(true);
		expect(own.gain.target).toBe(0);
		expect(nodes().master.gain.target).toBe(0);
		audio.setMuted(true);
		audio.cover(false);
		expect(own.gain.target).toBe(0);
		expect(nodes().master.gain.target).toBe(0);
		audio.setMuted(false);
		audio.hush(true);
		audio.cover(true);
		audio.cover(false);
		expect(nodes().master.gain.target).toBe(0);
		expect(own.gain.target).toBe(1);
	});
});

describe('muffled indoors (#719)', () => {
	/** The outside bus's nodes, found by what they connect to: input → dry → master, input → walls → wet → master. */
	function walls(ctx: FakeContext, master: FakeGain) {
		const lowpass = ctx.filters.find(
			(f) => f.type === 'lowpass' && f.frequency.value === MUFFLE.cutoffHz
		)!;
		const shelf = ctx.filters.find((f) => f.type === 'lowshelf')!;
		const input = ctx.gains.find((g) => g.connected.includes(lowpass))!;
		const dry = input.connected.find((n) => n !== lowpass) as FakeGain;
		const wet = lowpass.connected[0] as FakeGain;
		expect(dry.connected).toEqual([master]);
		expect(wet.connected).toEqual([master]);
		expect(shelf.connected).toEqual([master]);
		return { input, dry, wet, shelf };
	}

	it('takes all but the Regis’s voice down under her, whatever the mute and MIA do (#4164)', async () => {
		const { audio, ctx } = setup('?muffle=on', {}, true);
		audio.duck(0.25);
		audio.resume();
		await settle();
		const { own, voice, lastWord } = audio.bus()! as unknown as Record<string, FakeGain>;
		const master = ctx().gains[0]!;
		const under = master.connected[0] as FakeGain;
		expect(own!.connected).toEqual([under]);
		expect(under.connected).toEqual([ctx().destination]);
		for (const hers of [voice!, lastWord!]) expect(hers.connected).toEqual([ctx().destination]);
		audio.duck(0.25);
		expect(under.gain.target).toBe(0.25);
		const quick = under.gain.tau!;
		// Muted under her, and she with it; and still muted once she is done.
		audio.setMuted(true);
		audio.duck(1);
		expect(under.gain.target).toBe(1);
		expect(under.gain.tau).toBeGreaterThan(quick);
		for (const g of [master, own!, voice!, lastWord!]) expect(g.gain.target).toBe(0);
		audio.setMuted(false);
		// MIA: a word on the player going down is heard all the same.
		audio.hush(true);
		expect([master, own!, voice!, lastWord!].map((g) => g.gain.target)).toEqual([0, 1, 0, 1]);
		audio.cover(true);
		expect(lastWord!.gain.target).toBe(0);
	});

	it('off (`?muffle=off`), builds no outside bus and plays the world into the master', async () => {
		const { audio, ctx } = setup('?muffle=off', {}, true);
		audio.resume();
		await settle();
		const master = ctx().gains[0]!;
		expect(audio.bus()).toMatchObject({ ctx: ctx(), out: master });
		expect(audio.bus()?.outside).toBeUndefined();
		expect(audio.bus()?.thump).toBeUndefined();
		expect(ctx().filters.some((f) => f.type === 'lowshelf')).toBe(false);
		audio.muffle(true);
		expect(ctx().gains.every((g) => g.gain.tau !== MUFFLE_TAU)).toBe(true);
	});

	it('on by default (#919), with no word in the link', async () => {
		const { audio, ctx } = setup('', {}, true, true);
		audio.resume();
		await settle();
		const master = ctx().gains[0]!;
		const { input } = walls(ctx(), master);
		expect(audio.bus()).toMatchObject({ out: master, outside: input });
	});

	it('on, plays the world through the outside bus: the engine, the intruder, the battle, the whoosh', async () => {
		const { audio, ctx } = setup('?muffle=on', {}, true);
		audio.resume();
		await settle();
		const master = ctx().gains[0]!;
		const { input, shelf } = walls(ctx(), master);
		expect(audio.bus()).toMatchObject({ out: master, outside: input, thump: shelf });
		// Everything the engine plays that is not a cue goes into it; nothing else of its goes to the master.
		const intoMaster = ctx().gains.filter((g) => g.connected.includes(master));
		expect(intoMaster).toHaveLength(3); // the dry and wet paths, and Minmei's song (#4287)
		expect(ctx().panners[0]!.connected).toEqual([input]);
		expect(ctx().gains.filter((g) => g.connected.includes(input)).length).toBeGreaterThanOrEqual(5);
	});

	it('glides behind the walls with the pilot indoors, and back to the open street', async () => {
		const { audio, ctx } = setup('?muffle=on', {}, true);
		audio.resume();
		await settle();
		const { dry, wet } = walls(ctx(), ctx().gains[0]!);
		expect([dry.gain.value, wet.gain.value]).toEqual([1, 0]);
		audio.muffle(true);
		expect(dry.gain.target).toBe(0);
		expect(wet.gain.target).toBeCloseTo(muffleMix(true).wet);
		expect(wet.gain.tau).toBeCloseTo(MUFFLE_TAU);
		audio.muffle(false);
		expect(dry.gain.target).toBe(1);
		expect(wet.gain.target).toBe(0);
	});

	it('remembers indoors from before the launch press builds the graph', async () => {
		const { audio, ctx } = setup('?muffle=on', {}, true);
		audio.muffle(true);
		audio.resume();
		await settle();
		const { dry, wet } = walls(ctx(), ctx().gains[0]!);
		expect(dry.gain.value).toBe(0);
		expect(wet.gain.value).toBeCloseTo(muffleMix(true).wet);
	});

	it('leaves the lock tone, a cue, on the master', async () => {
		const { audio, ctx } = setup('?muffle=on', {}, true);
		audio.resume();
		await settle();
		ctx().state = 'running';
		audio.lockTone('locked', 1000);
		const tone = ctx().oscillators.at(-1)!;
		expect((tone.connected[0] as FakeGain).connected).toEqual([ctx().gains[0]]);
	});

	it('plays target acquire as the seeker’s two pips, seeking then locked (#266)', async () => {
		const { audio, ctx } = setup('', {}, true);
		audio.resume();
		await settle();
		ctx().state = 'running';
		const before = ctx().oscillators.length;
		audio.acquireTick();
		const [first, second] = ctx().oscillators.slice(before);
		expect(ctx().oscillators.length - before).toBe(2);
		expect(first!.frequency.value).toBe(LOCK_TONE.seeking.hz);
		expect(second!.frequency.value).toBe(LOCK_TONE.locked.hz);
		expect(second!.started! - first!.started!).toBeCloseTo(ACQUIRE_PIP_GAP_S, 9);
		expect((second!.connected[0] as FakeGain).connected).toEqual([ctx().gains[0]]);
	});
});

describe('the film clips on the engine’s bus (#310)', () => {
	it('plays a footfall on the master, through the one mute', async () => {
		const { audio, ctx, nodes } = setup('?film=0', {}, false);
		audio.resume();
		await settle();
		ctx().currentTime = 4;
		audio.film.footfall(1, false);
		await settle();
		audio.film.footfall(1, false);
		const shot = ctx().sources.find((s) => s.started?.[0] === 4 && !s.loop);
		expect(shot).toBeDefined();
		const env = shot!.connected[0] as FakeGain;
		expect(env.connected).toEqual([nodes().master]);
	});

	it('lists every film file for the audio check, and how often each use played', async () => {
		const { audio, probe } = setup('?film=0', {}, false);
		expect(Object.keys(probe().files)).toContain('sdf1_alarm.m4a');
		expect(Object.keys(probe().files)).toContain('mech_footstep.ogg');
		// The sounds loaded only where needed, on request (#570).
		expect(Object.keys(await probe().lazyFiles())).toContain('city_ambiance_loop.m4a');
		// The trams' run (#1016), or the check finds no file for its loop points.
		expect(Object.keys(await probe().lazyFiles())).toEqual(
			expect.arrayContaining(['monorail_movement_loop.ogg', 'monorail_movement_loop.m4a'])
		);
		audio.resume();
		await settle();
		expect(probe().film?.().footfall).toBe(0);
	});

	it('times a late alarm on the clock it is given, the run’s, not the page’s (#570)', async () => {
		// A frame that stalls the page for seconds moves the run on only a
		// fraction of that: the deck beat is still on, so its alarm still sounds.
		const deps = (): EngineAudioDeps => ({
			createContext: () => new FakeContext() as unknown as AudioContext,
			load: (url) => Promise.resolve(Object.assign(new ArrayBuffer(8), { url })),
			ogg: true,
			doc: Object.assign(new EventTarget(), { hidden: false }),
			expose: (p) => (probe = p)
		});
		let probe: AudioProbe | null = null;
		const alarmsAfter = async (runMs: number) => {
			const clock = { ms: 0 };
			const audio = createEngineAudio('?ambience=off&whoosh=off&film=0', deps(), {
				now: () => clock.ms
			});
			audio.film.alarm();
			clock.ms = runMs;
			audio.resume();
			await settle();
			await settle();
			audio.film.frame(false, 16);
			return probe!.film?.().alarm;
		};
		expect(await alarmsAfter(500)).toBe(ALARM_PLAYS);
		expect(await alarmsAfter(5000)).toBe(0);
	});

	it('is a silent seam, never throwing, with ?film=off', () => {
		const { audio, probe } = setup();
		expect(() => audio.film.footfall(1, true)).not.toThrow();
		expect(probe().film).toBeUndefined();
	});
});

describe('tunnel acoustics (#2225)', () => {
	beforeEach(() => {
		tunnelBusReal.on = true;
	});
	afterEach(() => {
		tunnelBusReal.on = false;
	});

	function setTunnel(audio: unknown, inside: boolean) {
		(audio as { tunnel?: (v: boolean) => void }).tunnel?.(inside);
	}

	function tunnelProbe(probe: unknown): boolean | null | undefined {
		return (probe as { inTunnel?: () => boolean | null }).inTunnel?.();
	}

	it('builds a parallel delay branch feeding master, bypassed outside', async () => {
		const { audio, ctx, probe } = setup('?muffle=off', {}, true);
		audio.resume();
		await settle();
		const master = ctx().gains[0]!;
		expect(ctx().delays).toHaveLength(1);
		const delay = ctx().delays[0]!;
		expect(delay.delayTime.value).toBeGreaterThanOrEqual(0.025);
		expect(delay.delayTime.value).toBeLessThanOrEqual(0.05);
		const input = ctx().gains.find((g) => g.connected.includes(delay))!;
		expect(input).toBeDefined();
		expect(audio.bus()).toMatchObject({ ctx: ctx(), out: input });
		expect(audio.bus()?.outside).toBeUndefined();
		const dry = input.connected.find((n) => n !== delay) as FakeGain;
		expect(dry.connected).toEqual([master]);
		expect(dry.gain.value).toBe(1);
		const shelf = ctx().filters.find((f) => f.type === 'lowshelf')!;
		expect(shelf).toBeDefined();
		const wet = shelf.connected[0] as FakeGain;
		expect(wet.connected).toEqual([master]);
		expect(wet.gain.value).toBe(0);
		expect(tunnelProbe(probe())).toBe(false);
	});

	it('glides into concrete echo inside the tunnel and back to open air outside', async () => {
		const { audio, ctx, probe } = setup('?muffle=off', {}, true);
		audio.resume();
		await settle();
		const delay = ctx().delays[0]!;
		const input = ctx().gains.find((g) => g.connected.includes(delay))!;
		const dry = input.connected.find((n) => n !== delay) as FakeGain;
		const shelf = ctx().filters.find((f) => f.type === 'lowshelf')!;
		const wet = shelf.connected[0] as FakeGain;

		setTunnel(audio, true);
		expect(tunnelProbe(probe())).toBe(true);
		expect(wet.gain.target).toBeGreaterThan(0);
		expect(wet.gain.tau).toBeCloseTo(0.18 / 3);
		expect(shelf.gain.target).toBeGreaterThan(0);

		setTunnel(audio, false);
		expect(tunnelProbe(probe())).toBe(false);
		expect(dry.gain.target).toBe(1);
		expect(wet.gain.target).toBe(0);
	});

	it('remembers tunnel state from before the launch press builds the graph', async () => {
		const { audio, ctx, probe } = setup('?muffle=off', {}, true);
		setTunnel(audio, true);
		audio.resume();
		await settle();
		const shelf = ctx().filters.find((f) => f.type === 'lowshelf')!;
		const wet = shelf.connected[0] as FakeGain;
		expect(wet.gain.value).toBeGreaterThan(0);
		expect(tunnelProbe(probe())).toBe(true);
	});
});

describe('the other players’ engines (#3034)', () => {
	it('each has a loop of its own, panned to where it is, let go when it is out of earshot', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		const before = ctx().sources.length;
		audio.mates([
			{ id: 3, gain: 0.2, pan: 0.5, rate: 1.1 },
			{ id: 5, gain: 0.1, pan: -0.5, rate: 0.9 }
		]);
		const theirs = ctx().sources.slice(before);
		expect(theirs.map((s) => s.loop)).toEqual([true, true]);
		expect(
			ctx()
				.panners.slice(-2)
				.map((p) => p.pan.target ?? p.pan.value)
		).toEqual([0.5, -0.5]);
		audio.mates([{ id: 3, gain: 0.3, pan: 0.4, rate: 1.2 }]);
		// The same loop goes on for one, and the other's ends.
		expect(ctx().sources.length).toBe(before + 2);
		expect(theirs[0]!.stoppedAt).toBeNull();
		expect(theirs[0]!.playbackRate.target).toBe(1.2);
		expect(theirs[1]!.stoppedAt).not.toBeNull();
	});
});
