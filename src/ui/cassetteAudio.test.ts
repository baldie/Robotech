import { describe, expect, it, vi } from 'vitest';
import { MINMEI_SONG_SECONDS, SONG_VOICE } from '../core/audio/cassetteSong';
import { SONG_VERB, songImpulse } from '../core/audio/songVerb';
import {
	CASSETTE,
	createCassette,
	playDisc,
	songDone,
	songEnded,
	songOn,
	takeDisc
} from '../core/cassette/cassette';
import { createCassetteAudio, type SongElement } from './cassetteAudio';

class FakeParam {
	value = 0;
	target: number | null = null;
	rampEnd: number | null = null;
	setTargetAtTime(target: number) {
		this.target = target;
	}
	cancelScheduledValues() {}
	setValueAtTime(value: number) {
		this.value = value;
	}
	linearRampToValueAtTime(value: number, endTime: number) {
		this.target = value;
		this.rampEnd = endTime;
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

	it('fades out over 5 s at MIA, unheard but running on; the next run has it back (#4287)', async () => {
		const { audio, elements, ctx, launch } = setup();
		launch();
		const full = audio.frame(stereo, true, ear);
		await settle();
		const at = (s: number, mia = true) => {
			ctx.currentTime = s;
			return audio.frame(stereo, true, ear, false, mia);
		};
		expect(at(10)).toBeCloseTo(full);
		expect(at(12.5)).toBeCloseTo(full * Math.SQRT1_2);
		expect(ctx.gains[0]!.gain.target).toBeCloseTo(full * Math.SQRT1_2);
		expect(at(14.9)).toBeGreaterThan(0);
		expect(at(15)).toBeCloseTo(0);
		expect(at(60)).toBe(0);
		expect(elements[0]!.paused).toBe(false);
		expect(at(61, false)).toBeCloseTo(full);
	});

	it('a disc put in while the player is MIA is not heard (#4287)', () => {
		const { audio, launch } = setup();
		launch();
		expect(audio.frame(stereo, false, ear, false, true)).toBe(0);
		expect(audio.frame(stereo, true, ear, false, true)).toBe(0);
		// Nor one that takes the place of a song still fading.
		audio.frame(stereo, true, ear);
		expect(audio.frame(stereo, true, ear, false, true)).toBeGreaterThan(0);
		audio.rewind();
		expect(audio.frame(stereo, true, ear, false, true)).toBe(0);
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

	describe('player-supplied disc song override (#3581)', () => {
		it('loops a shorter custom file until core ends the song, and fades out a longer one when time is up', async () => {
			vi.useFakeTimers();
			try {
				const { audio, elements, ctx, launch } = setup();
				launch();
				audio.setOverride('blob:short-or-long-song');
				expect(elements[0]!.src).toBe('blob:short-or-long-song');
				// Shorter custom files loop until core's MINMEI_SONG_SECONDS timer ends.
				expect(elements[0]!.loop).toBe(true);

				audio.frame(stereo, true, ear);
				await vi.advanceTimersByTimeAsync(0);
				expect(elements[0]!.paused).toBe(false);
				// Street echo reverb and panner stay wired identically.
				expect(ctx.convolvers).toHaveLength(1);

				// Core ends the song on time (fadeOut = true): fades out smoothly over 0.5 s.
				expect(audio.frame(stereo, false, ear, true)).toBe(0);
				expect(ctx.gains[0]!.gain.target).toBe(0);
				expect(ctx.gains[0]!.gain.rampEnd).toBeCloseTo(0.5);
				await vi.advanceTimersByTimeAsync(600);
				expect(elements[0]!.paused).toBe(true);
			} finally {
				vi.useRealTimers();
			}
		});

		it('falls back to the game track immediately when a custom file fails to play', async () => {
			const { audio, elements, launch } = setup();
			launch();
			let broken = 0;
			elements[0]!.refuse = 'NotSupportedError';
			audio.setOverride('blob:broken-disc-song', () => broken++);

			audio.frame(stereo, true, ear);
			// First play fails on the custom blob; fallback switches to game track (refuse cleared).
			elements[0]!.refuse = null;
			await settle();

			expect(broken).toBe(1);
			expect(elements[0]!.src).toBe('song.ogg');
			expect(elements[0]!.loop).toBe(false);
			expect(elements[0]!.paused).toBe(false);
		});

		it('keeps a good custom song when a pause cuts its play short, and asks again', async () => {
			const { audio, elements, launch } = setup();
			launch();
			let broken = 0;
			audio.setOverride('blob:slow-to-load', () => broken++);
			elements[0]!.refuse = 'AbortError';
			audio.frame(stereo, true, ear);
			await settle();
			expect(broken).toBe(0);
			expect(elements[0]!.src).toBe('blob:slow-to-load');

			elements[0]!.refuse = null;
			audio.frame(stereo, true, ear);
			await settle();
			expect(elements[0]!.paused).toBe(false);
		});

		it('switches live between custom and game track without reload', async () => {
			const { audio, elements, launch } = setup();
			launch();
			audio.frame(stereo, true, ear);
			await settle();
			expect(elements[0]!.src).toBe('song.ogg');

			audio.setOverride('blob:my-idol-song');
			await settle();
			expect(elements[0]!.src).toBe('blob:my-idol-song');
			expect(elements[0]!.loop).toBe(true);
			expect(elements[0]!.paused).toBe(false);

			audio.setOverride(null);
			await settle();
			expect(elements[0]!.src).toBe('song.ogg');
			expect(elements[0]!.loop).toBe(false);
			expect(elements[0]!.paused).toBe(false);
		});

		it('a short custom file and a long custom file leave core song timing identical (MINMEI_SONG_SECONDS)', async () => {
			// Core ends the song strictly on MINMEI_SONG_SECONDS, regardless of the player file's length.
			const runWith = async (overrideUrl: string | null) => {
				const { audio, elements, launch } = setup();
				launch();
				if (overrideUrl) audio.setOverride(overrideUrl);
				let state = playDisc(takeDisc(createCassette(), 0), 0, 1000);
				const stepMs = 1000;
				const history: string[] = [];
				for (let t = 1000; t <= 1000 + (MINMEI_SONG_SECONDS + 2) * 1000; t += stepMs) {
					if (songDone(state, t, CASSETTE)) state = songEnded(state);
					const on = songOn(state, t);
					audio.frame(stereo, on, ear, !on);
					history.push(`${t}:${state.phase}:${on}`);
				}
				return { state, history, loop: elements[0]!.loop };
			};
			const defaultRun = await runWith(null);
			const shortCustom = await runWith('blob:short-10s-song');
			const longCustom = await runWith('blob:long-900s-song');

			expect(shortCustom.loop).toBe(true);
			expect(longCustom.loop).toBe(true);
			expect(defaultRun.loop).toBe(false);
			expect(shortCustom.state).toEqual(defaultRun.state);
			expect(longCustom.state).toEqual(defaultRun.state);
			expect(shortCustom.history).toEqual(defaultRun.history);
			expect(longCustom.history).toEqual(defaultRun.history);
		});
	});
});
