import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLOWER_CLIPS, FLOWER_SOUND, flowerGain } from '../core/audio/flowers';
import { FLOWER_URLS, createFlowerAudio } from './flowerAudio';

class FakeParam {
	value = 0;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.value = v;
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.value = v;
		this.events.push(['ramp', v, t]);
	}
	cancelScheduledValues(t: number) {
		this.events.push(['cancel', 0, t]);
	}
}

class FakeNode {
	connected: unknown[] = [];
	disconnected = false;
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
	disconnect() {
		this.disconnected = true;
	}
}

class FakeGain extends FakeNode {
	gain = new FakeParam();
}

class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	startedAt: number | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(when = 0) {
		this.startedAt = when;
	}
	stop(when = 0) {
		this.stoppedAt = when;
	}
}

const DURATIONS: Record<string, number> = Object.fromEntries(
	Object.entries(FLOWER_URLS).flatMap(([clip, urls]) => [
		[urls.ogg, FLOWER_CLIPS[clip as keyof typeof FLOWER_CLIPS].seconds],
		[urls.aac, FLOWER_CLIPS[clip as keyof typeof FLOWER_CLIPS].seconds]
	])
);

class FakeContext {
	state = 'running';
	currentTime = 0;
	sources: FakeSource[] = [];
	createGain() {
		return new FakeGain();
	}
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { url?: string }) {
		const url = data.url ?? '';
		return Promise.resolve({ url, duration: DURATIONS[url] ?? 1 });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createFlowerAudio (#3459)', () => {
	let ctx: FakeContext;
	let out: FakeNode;
	let outside: FakeNode;
	let fetched: string[];

	beforeEach(() => {
		ctx = new FakeContext();
		out = new FakeNode();
		outside = new FakeNode();
		fetched = [];
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return 'probably';
				}
			}
		);
		vi.stubGlobal('fetch', (url: string) => {
			fetched.push(url);
			return Promise.resolve({
				ok: true,
				arrayBuffer: () => Promise.resolve(Object.assign(new ArrayBuffer(8), { url }))
			});
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('warms all five clips once and rotates brush takes without repeating back to back', async () => {
		const audio = createFlowerAudio(
			{
				bus: () => ({
					ctx: ctx as unknown as AudioContext,
					out: out as unknown as AudioNode,
					outside: outside as unknown as AudioNode
				})
			},
			{ random: () => 0 }
		);
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toHaveLength(5);
		expect(fetched.every((u) => u.endsWith('.ogg'))).toBe(true);

		ctx.currentTime = 1;
		expect(audio.brush()).toBe(true);
		const [first] = ctx.sources;
		expect(first!.buffer!.url).toBe(FLOWER_URLS.earth_flower_brush_1.ogg);
		const env1 = first!.connected[0] as FakeGain;
		expect(env1.connected).toEqual([outside]);
		expect(env1.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(flowerGain('earth_flower_brush_1', FLOWER_SOUND.brushLufs), 9),
			expect.closeTo(1 + FLOWER_SOUND.brushFadeInS, 9)
		]);

		// A second brush cuts the first cleanly and picks a different take.
		ctx.currentTime = 1.4;
		expect(audio.brush()).toBe(true);
		expect(first!.stoppedAt).toBeCloseTo(1.4 + FLOWER_SOUND.brushCutS + 0.01, 6);
		const second = ctx.sources[1]!;
		expect(second.buffer!.url).not.toBe(first!.buffer!.url);

		second.onended!();
		expect(second.disconnected).toBe(true);
		expect((second.connected[0] as FakeGain).disconnected).toBe(true);
	});

	it('plays pull takes in turn while held, crossfade-loops short pull_2 with no gap, and fades out on release', async () => {
		// Starts on pull_2 (0.87 s) when random returns 0.9.
		const audio = createFlowerAudio(
			{
				bus: () => ({
					ctx: ctx as unknown as AudioContext,
					out: out as unknown as AudioNode,
					outside: outside as unknown as AudioNode
				})
			},
			{ random: () => 0.9 }
		);
		audio.warm();
		await settle();
		await settle();

		ctx.currentTime = 2;
		audio.pull(true);
		expect(audio.pulling).toBe(true);
		expect(ctx.sources).toHaveLength(1);
		const first = ctx.sources[0]!;
		expect(first.buffer!.url).toBe(FLOWER_URLS.earth_flower_pull_2.ogg);
		expect(first.startedAt).toBe(2);

		// Mid-clip: stays on the same single voice.
		ctx.currentTime = 2.5;
		audio.pull(true);
		expect(ctx.sources).toHaveLength(1);

		// Entering the crossfade window before pull_2 ends (2 + 0.87 - 0.12 = 2.75):
		// outgoing fades out while a continuation fades in smoothly.
		ctx.currentTime = 2.78;
		audio.pull(true);
		expect(ctx.sources).toHaveLength(2);
		const second = ctx.sources[1]!;
		expect(second.buffer!.url).toBe(FLOWER_URLS.earth_flower_pull_2.ogg);
		expect(second.startedAt).toBe(2.78);
		expect(first.stoppedAt).toBeCloseTo(2.78 + (2.87 - 2.78) + 0.01, 6);

		// Release mid-hold: both active and crossfading voices fade out cleanly.
		ctx.currentTime = 3.1;
		audio.pull(false);
		expect(audio.pulling).toBe(false);
		expect(second.stoppedAt).toBeCloseTo(3.1 + FLOWER_SOUND.pullFadeOutS + 0.01, 6);

		// Next pull alternates to pull_1 (never repeating pull_2 back to back).
		ctx.currentTime = 5;
		audio.pull(true);
		expect(ctx.sources).toHaveLength(3);
		expect(ctx.sources[2]!.buffer!.url).toBe(FLOWER_URLS.earth_flower_pull_1.ogg);
	});

	it('returns false before decode, while suspended, or without a bus, and falls back to AAC', async () => {
		const noBus = createFlowerAudio({ bus: () => null });
		expect(noBus.brush()).toBe(false);
		noBus.pull(true);
		expect(noBus.pulling).toBe(false);

		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return '';
				}
			}
		);
		const audio = createFlowerAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		// Not decoded yet: returns false without advancing state.
		expect(audio.brush()).toBe(false);
		expect(fetched.every((u) => u.endsWith('.m4a'))).toBe(true);
		await settle();
		await settle();

		ctx.state = 'suspended';
		expect(audio.brush()).toBe(false);
		audio.pull(true);
		expect(audio.pulling).toBe(false);

		ctx.state = 'running';
		expect(audio.brush()).toBe(true);
		expect(ctx.sources[0]!.buffer!.url).toMatch(/\.m4a$/);
	});

	it('stops both brush and pull voices on restart', async () => {
		const audio = createFlowerAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();

		ctx.currentTime = 1;
		audio.brush();
		audio.pull(true);
		expect(audio.pulling).toBe(true);

		ctx.currentTime = 1.2;
		audio.stop();
		expect(audio.pulling).toBe(false);
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(1.2 + FLOWER_SOUND.brushCutS + 0.01, 6);
		expect(ctx.sources[1]!.stoppedAt).toBeCloseTo(1.2 + FLOWER_SOUND.pullFadeOutS + 0.01, 6);
	});
});
