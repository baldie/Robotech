import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngineAudio, type AudioProbe, type EngineAudioDeps } from './engineAudio';
import { BURNER_GAIN, engineMix } from '../core/audio/engine';
import { SPOOL_SECONDS, stepThrust } from '../core/exhaust/plume';
import loops from '../../assets/audio/sfx/loops.json';

/** An AudioParam that remembers where it was last told to go. */
class FakeParam {
	value = 0;
	target: number | null = null;
	setTargetAtTime(target: number) {
		this.target = target;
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
	constructor() {
		FakeContext.made.push(this);
	}
	createGain() {
		const g = new FakeGain();
		this.gains.push(g);
		return g;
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
			: Promise.resolve({ data });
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

function setup(search = '', overrides: Partial<EngineAudioDeps> = {}) {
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
	const audio = createEngineAudio(search, deps);
	const ctx = () => FakeContext.made[0]!;
	/** [master, jet, burner]: the order the graph is built in. */
	const nodes = () => {
		const [master, jet, burner] = ctx().gains;
		const [jetSource, burnerSource] = ctx().sources;
		return { master: master!, jet: jet!, burner: burner!, jetSource, burnerSource };
	};
	return { audio, ctx, nodes, loaded, doc, probe: () => probe! };
}

describe('createEngineAudio', () => {
	afterEach(() => vi.restoreAllMocks());

	it('fetches at once but makes no AudioContext before the first gesture, and only one after', () => {
		const { audio, loaded } = setup();
		expect(loaded).toHaveLength(2);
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

	it('does nothing at all with ?engine=off', () => {
		const { audio, loaded } = setup('?engine=off');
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
		expect(loaded.filter((u) => u.includes('.m4a'))).toHaveLength(2);
		expect(ctx().sources).toHaveLength(2);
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

describe('the audio probe (#109)', () => {
	it('lists all four encoded files, whichever codec plays', () => {
		const { probe } = setup('', { ogg: false });
		const files = probe().files;
		expect(Object.keys(files).sort()).toEqual([
			'afterburner_loop.m4a',
			'afterburner_loop.ogg',
			'jet_engine_loop.m4a',
			'jet_engine_loop.ogg'
		]);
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
			burnerRate: engineMix(0).burnerRate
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
