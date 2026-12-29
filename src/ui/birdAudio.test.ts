import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BIRD_SOUND, birdFalloff, birdGain } from '../core/audio/birds';
import type { Ear } from '../core/audio/intruder';
import { BIRD_URLS, createBirdAudio } from './birdAudio';

class FakeParam {
	value = 1;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.events.push(['ramp', v, t]);
	}
	setTargetAtTime(v: number, t: number, tau: number) {
		this.events.push(['target', v, t + tau]);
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

class FakePanner extends FakeNode {
	pan = new FakeParam();
}

class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	playbackRate = new FakeParam();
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

class FakeContext {
	state = 'running';
	currentTime = 0;
	sources: FakeSource[] = [];
	createGain() {
		return new FakeGain();
	}
	createStereoPanner() {
		return new FakePanner();
	}
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { url?: string }) {
		const url = data.url ?? '';
		const duration = url.includes('birds_2') ? 2.845 : 1.86;
		return Promise.resolve({ url, duration });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const ear: Ear = {
	eye: { x: 0, y: 1.6, z: 0 },
	target: { x: 0, y: 1.6, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('createBirdAudio (#3467)', () => {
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

	it('warms both takes, alternates without repeating, pans onto outside, and fades cleanly', async () => {
		const audio = createBirdAudio(
			{
				bus: () => ({
					ctx: ctx as unknown as AudioContext,
					out: out as unknown as AudioNode,
					outside: outside as unknown as AudioNode
				})
			},
			{ random: () => 0.5 }
		);
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual([BIRD_URLS.earth_birds_1.ogg, BIRD_URLS.earth_birds_2.ogg]);

		ctx.currentTime = 2;
		audio.step({ startled: [{ x: 30, y: 1.6, z: 0 }] }, ear);
		expect(ctx.sources).toHaveLength(1);
		const first = ctx.sources[0]!;
		const firstUrl = first.buffer!.url;
		expect(first.startedAt).toBe(2);
		expect(first.playbackRate.value).toBeCloseTo(1, 6);
		const firstEnv = first.connected[0] as FakeGain;
		const firstPan = firstEnv.connected[0] as FakePanner;
		expect(firstPan.pan.value).toBeGreaterThan(0.5);
		// Connects to bus.outside so indoor wall muffle (#719) covers rooftop birds.
		expect(firstPan.connected).toEqual([outside]);
		const firstClip = firstUrl === BIRD_URLS.earth_birds_2.ogg ? 'earth_birds_2' : 'earth_birds_1';
		expect(firstEnv.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(birdGain(firstClip) * birdFalloff(30), 9),
			expect.closeTo(2 + BIRD_SOUND.fadeInS, 9)
		]);
		expect(firstEnv.gain.events.at(-1)).toEqual([
			'ramp',
			0,
			expect.closeTo(2 + first.buffer!.duration, 6)
		]);

		// Next startled flock uses the other take (no back-to-back repeat).
		ctx.currentTime = 4;
		audio.step({ startled: [{ x: 0, y: 1.6, z: 10 }] }, ear);
		expect(ctx.sources).toHaveLength(2);
		const second = ctx.sources[1]!;
		expect(second.buffer!.url).not.toBe(firstUrl);
		const secondEnv = second.connected[0] as FakeGain;
		expect(secondEnv.connected).toEqual([outside]);

		first.onended!();
		expect(first.disconnected).toBe(true);
		expect(firstEnv.disconnected).toBe(true);
		expect(firstPan.disconnected).toBe(true);
	});

	it('enforces the voice cap by fading out the oldest voice and stops cleanly on reset', async () => {
		const audio = createBirdAudio(
			{
				bus: () => ({
					ctx: ctx as unknown as AudioContext,
					out: out as unknown as AudioNode
				})
			},
			{ lowPower: true, random: () => 0.5 }
		);
		audio.warm();
		await settle();
		await settle();

		ctx.currentTime = 1;
		audio.step({ startled: [{ x: 0, y: 8, z: 10 }] }, ear);
		ctx.currentTime = 1.2;
		audio.step({ startled: [{ x: 10, y: 8, z: 10 }] }, ear);
		expect(ctx.sources).toHaveLength(2);
		expect(ctx.sources[0]!.stoppedAt).toBeNull();

		// Third burst exceeds lowPower cap (2): oldest voice fades out and stops.
		ctx.currentTime = 1.4;
		audio.step({ startled: [{ x: -10, y: 8, z: 10 }] }, ear);
		expect(ctx.sources).toHaveLength(3);
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(1.4 + BIRD_SOUND.fadeOutS * 2, 6);

		// Run restart fades out remaining active voices.
		ctx.currentTime = 2;
		audio.stop();
		expect(ctx.sources[1]!.stoppedAt).toBeCloseTo(2 + BIRD_SOUND.fadeOutS * 2, 6);
		expect(ctx.sources[2]!.stoppedAt).toBeCloseTo(2 + BIRD_SOUND.fadeOutS * 2, 6);
	});

	it('skips missing bus, suspended contexts, out-of-range flocks, and falls back to AAC', async () => {
		const noBus = createBirdAudio({ bus: () => null });
		noBus.step({ startled: [{ x: 0, y: 8, z: 10 }] }, ear);
		expect(ctx.sources).toHaveLength(0);

		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return '';
				}
			}
		);
		const audio = createBirdAudio(
			{
				bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
			},
			{ random: () => 0 }
		);
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual([BIRD_URLS.earth_birds_1.aac, BIRD_URLS.earth_birds_2.aac]);

		audio.step({ startled: [{ x: 500, y: 8, z: 0 }] }, ear);
		expect(ctx.sources).toHaveLength(0);

		ctx.state = 'suspended';
		audio.step({ startled: [{ x: 0, y: 8, z: 10 }] }, ear);
		expect(ctx.sources).toHaveLength(0);

		ctx.state = 'running';
		audio.step({ startled: [{ x: 0, y: 8, z: 10 }] }, ear);
		expect(ctx.sources).toHaveLength(1);
		expect(ctx.sources[0]!.buffer!.url).toBe(BIRD_URLS.earth_birds_1.aac);
	});
});
