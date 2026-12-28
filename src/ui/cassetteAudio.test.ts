import { describe, expect, it, vi } from 'vitest';
import { SONG_VOICE } from '../core/audio/cassetteSong';
import { SONG_VERB, songImpulse } from '../core/audio/songVerb';
import { createCassetteAudio, type SongElement } from './cassetteAudio';

class FakeParam {
	value = 0;
	target: number | null = null;
	setTargetAtTime(target: number) {
		this.target = target;
	}
	cancelScheduledValues() {}
	setValueAtTime(value: number) {
		this.value = value;
	}
	linearRampToValueAtTime(value: number) {
		this.target = value;
	}
}
class FakeNode {
	connected: unknown[] = [];
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
	disconnect() {}
}
class FakeContext {
	state = 'running';
	currentTime = 0;
	out = new FakeNode();
	sources: { el: unknown; node: FakeNode }[] = [];
	gains: (FakeNode & { gain: FakeParam })[] = [];
	createMediaElementSource(el: unknown) {
		const node = new FakeNode();
		this.sources.push({ el, node });
		return node;
	}
	createGain() {
		const g = Object.assign(new FakeNode(), { gain: new FakeParam() });
		this.gains.push(g);
		return g;
	}
	sampleRate = 8000;
	pans: FakeNode[] = [];
	convolvers: (FakeNode & { buffer: FakeBuffer | null })[] = [];
	createStereoPanner() {
		const p = Object.assign(new FakeNode(), { pan: new FakeParam() });
		this.pans.push(p);
		return p;
	}
	createConvolver() {
		const c = Object.assign(new FakeNode(), { buffer: null as FakeBuffer | null });
		this.convolvers.push(c);
		return c;
	}
	createBuffer(channels: number, length: number, rate: number) {
		return new FakeBuffer(channels, length, rate);
	}
}
class FakeBuffer {
	readonly data: Float32Array[];
	constructor(
		readonly numberOfChannels: number,
		readonly length: number,
		readonly sampleRate: number
	) {
		this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
	}
	copyToChannel(from: Float32Array, channel: number) {
		this.data[channel]!.set(from);
	}
}
class FakeElement implements SongElement {
	src = '';
	loop = false;
	preload = '';
	paused = true;
	ended = false;
	private time = 0;
	get currentTime() {
		return this.time;
	}
	// A seek clears `ended`, as in the page.
	set currentTime(t: number) {
		this.time = t;
		this.ended = false;
	}
	plays = 0;
	refuse: string | null = null;
	constructor(private readonly ogg: boolean) {}
	canPlayType(type: string) {
		return type.includes('ogg') && this.ogg ? 'probably' : '';
	}
	play() {
		this.plays++;
		if (this.refuse) return Promise.reject(new DOMException('no', this.refuse));
		this.paused = false;
		return Promise.resolve();
	}
	pause() {
		this.paused = true;
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const ear = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const stereo = { x: 0, y: 0, z: 5 };

function setup({
	ogg = true,
	refuse = null as string | null,
	verb = undefined as boolean | undefined,
	/** The song the game ships (CASSETTE_SONG), not a stand-in. */
	shipped = false
} = {}) {
	const ctx = new FakeContext();
	let bus: { ctx: AudioContext; out: AudioNode } | null = null;
	const elements: FakeElement[] = [];
	const gestures: (() => void)[] = [];
	const audio = createCassetteAudio(
		{ bus: () => bus },
		{
			element: () => {
				const el = new FakeElement(ogg);
				el.refuse = refuse;
				elements.push(el);
				return el;
			},
			onGesture: (retry) => gestures.push(retry),
			...(shipped ? {} : { song: { ogg: 'song.ogg', aac: 'song.m4a' } }),
			...(verb === undefined ? {} : { verb })
		}
	);
	const launch = () => (bus = { ctx: ctx as unknown as AudioContext, out: ctx.out as never });
	return { audio, ctx, elements, gestures, launch };
}

describe("Minmei's cassette's song from the stereo (#569)", () => {
	it('fetches the recording when made (the pickup), as a stream played once (#1969), OGG where it plays', () => {
		const { elements } = setup();
		expect(elements).toHaveLength(1);
		expect(elements[0]!.src).toBe('song.ogg');
		expect(elements[0]!.loop).toBe(false);
		expect(elements[0]!.preload).toBe('auto');
		expect(setup({ ogg: false }).elements[0]!.src).toBe('song.m4a');
	});

	it('ships minmei_song_1 (#3472): the .ogg where it plays, the .m4a elsewhere', () => {
		expect(setup({ shipped: true }).elements[0]!.src).toMatch(/minmei_song_1\.ogg/);
		expect(setup({ shipped: true, ogg: false }).elements[0]!.src).toMatch(/minmei_song_1\.m4a/);
	});

	it('never starts again once played to its end, till a new disc rewinds it (#1969)', async () => {
		const { audio, elements, launch } = setup();
		launch();
		audio.frame(stereo, true, ear);
		await settle();
		const el = elements[0]!;
		// The recording runs out a frame before core ends the song: it stays quiet.
		el.paused = true;
		el.ended = true;
		audio.frame(stereo, true, ear);
		await settle();
		expect(el.plays).toBe(1);
		// The next disc goes in: from the top.
		audio.rewind();
		expect(el.currentTime).toBe(0);
		audio.frame(stereo, true, ear);
		await settle();
		expect(el.plays).toBe(2);
	});

	it('plays nothing until the stereo plays and the sound has launched', () => {
		const { audio, elements, ctx, launch } = setup();
		expect(audio.frame(stereo, true, ear)).toBe(0);
		launch();
		expect(audio.frame(stereo, false, ear)).toBe(0);
		expect(elements[0]!.plays).toBe(0);
		expect(ctx.sources).toHaveLength(0);
	});

	it("streams through a gain and a panner into the engine's bus, at its heard level", async () => {
		const { audio, elements, ctx, launch } = setup();
		launch();
		const heard = audio.frame(stereo, true, ear);
		await settle();
		expect(elements[0]!.paused).toBe(false);
		expect(heard).toBeGreaterThan(0);
		expect(heard).toBeLessThanOrEqual(SONG_VOICE.level);
		expect(ctx.sources[0]!.el).toBe(elements[0]);
		const gain = ctx.gains[0]!;
		// It fades in from silence, never clicks on.
		expect(gain.gain.value).toBe(0);
		expect(gain.gain.target).toBeCloseTo(heard);
		const pan = gain.connected[0] as FakeNode;
		const dry = pan.connected[0] as FakeNode & { gain: FakeParam };
		expect(dry.gain.value).toBe(SONG_VERB.dry);
		expect(dry.connected).toEqual([ctx.out]);
		// One play, however many frames.
		audio.frame(stereo, true, ear);
		expect(elements[0]!.plays).toBe(1);
	});

	it('echoes off the empty city: a reverb on its own branch only, into the same bus (#748)', async () => {
		const { audio, ctx, launch } = setup();
		launch();
		audio.frame(stereo, true, ear);
		await settle();
		const level = ctx.gains[0]!;
		// After the song's level, it splits: dry through the panner, wet through the convolver.
		expect(level.connected).toHaveLength(2);
		expect(level.connected[0]).toBe(ctx.pans[0]);
		const convolver = ctx.convolvers[0]!;
		expect(level.connected[1]).toBe(convolver);
		// Its impulse: the generated ghost-town room, two channels, at the context's rate.
		const ir = songImpulse(ctx.sampleRate);
		expect(convolver.buffer!.numberOfChannels).toBe(2);
		expect(convolver.buffer!.length).toBe(ir[0].length);
		expect(convolver.buffer!.data[0]!.slice(0, 2000)).toEqual(ir[0].slice(0, 2000));
		expect(convolver.buffer!.data[1]!.slice(0, 2000)).toEqual(ir[1].slice(0, 2000));
		const wet = convolver.connected[0] as FakeNode & { gain: FakeParam };
		expect(wet.gain.value).toBe(SONG_VERB.wet);
		expect(wet.connected).toEqual([ctx.out]);
		// Nothing else reaches the convolver: only the song is wet.
		const into = [...ctx.gains, ...ctx.pans, ...ctx.sources.map((x) => x.node)].filter((n) =>
			n.connected.includes(convolver)
		);
		expect(into).toEqual([level]);
	});

	it('plays dry with ?songverb=off: no convolver, the song straight to the bus', async () => {
		const { audio, ctx, launch } = setup({ verb: false });
		launch();
		audio.frame(stereo, true, ear);
		await settle();
		expect(ctx.convolvers).toHaveLength(0);
		const level = ctx.gains[0]!;
		expect(level.connected).toEqual([ctx.pans[0]]);
		const dry = ctx.pans[0]!.connected[0] as FakeNode & { gain: FakeParam };
		expect(dry.gain.value).toBe(1);
		expect(dry.connected).toEqual([ctx.out]);
	});

	it('cuts out when the stereo goes, and a restart takes it back to the top', async () => {
		vi.useFakeTimers();
		try {
			const { audio, elements, ctx, launch } = setup();
			launch();
			audio.frame(stereo, true, ear);
			await vi.advanceTimersByTimeAsync(0);
			elements[0]!.currentTime = 42;
			expect(audio.frame(stereo, false, ear)).toBe(0);
			expect(ctx.gains[0]!.gain.target).toBe(0);
			await vi.advanceTimersByTimeAsync(100);
			expect(elements[0]!.paused).toBe(true);
			audio.rewind();
			expect(elements[0]!.currentTime).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it('a play refused for want of a gesture is tried again on the next one', async () => {
		const { audio, elements, gestures, launch } = setup({ refuse: 'NotAllowedError' });
		launch();
		audio.frame(stereo, true, ear);
		await settle();
		audio.frame(stereo, true, ear);
		expect(elements[0]!.plays).toBe(1);
		expect(gestures).toHaveLength(1);
		elements[0]!.refuse = null;
		gestures[0]!();
		await settle();
		expect(elements[0]!.paused).toBe(false);
	});

	it('a song that cannot play is silent and ducks nothing, and is not asked again', async () => {
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { audio, elements, launch } = setup({ refuse: 'NotSupportedError' });
		launch();
		audio.frame(stereo, true, ear);
		await settle();
		expect(audio.frame(stereo, true, ear)).toBe(0);
		expect(elements[0]!.plays).toBe(1);
		expect(err).toHaveBeenCalled();
		err.mockRestore();
	});

	it('with an empty slot (#2161) fetches nothing and is silent: the stereo still plays in core', () => {
		const made: unknown[] = [];
		const audio = createCassetteAudio(
			{ bus: () => null },
			{ element: () => (made.push(1), new FakeElement(true)), song: null }
		);
		expect(made).toHaveLength(0);
		expect(audio.frame(stereo, true, ear)).toBe(0);
		audio.rewind();
	});
});
