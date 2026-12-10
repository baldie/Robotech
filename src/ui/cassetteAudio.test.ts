import { describe, expect, it, vi } from 'vitest';
import { SONG_VOICE } from '../core/audio/cassetteSong';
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
	createStereoPanner() {
		return Object.assign(new FakeNode(), { pan: new FakeParam() });
	}
}
class FakeElement implements SongElement {
	src = '';
	loop = false;
	preload = '';
	currentTime = 0;
	paused = true;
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

function setup({ ogg = true, refuse = null as string | null } = {}) {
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
			onGesture: (retry) => gestures.push(retry)
		}
	);
	const launch = () => (bus = { ctx: ctx as unknown as AudioContext, out: ctx.out as never });
	return { audio, ctx, elements, gestures, launch };
}

describe("Minmei's cassette's song from the stereo (#569)", () => {
	it('fetches the recording when made (the pickup), as a looping stream, OGG where it plays', () => {
		const { elements } = setup();
		expect(elements).toHaveLength(1);
		expect(elements[0]!.src).toMatch(/minmei_song_1\.ogg/);
		expect(elements[0]!.loop).toBe(true);
		expect(elements[0]!.preload).toBe('auto');
		expect(setup({ ogg: false }).elements[0]!.src).toMatch(/minmei_song_1\.m4a/);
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
		expect(pan.connected[0]).toBe(ctx.out);
		// One play, however many frames.
		audio.frame(stereo, true, ear);
		expect(elements[0]!.plays).toBe(1);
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
});
