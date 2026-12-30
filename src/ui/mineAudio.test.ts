import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ear } from '../core/audio/intruder';
import { MINE_PICKUP, MINE_SOUND, mineArmVoice, mineGain } from '../core/audio/mines';
import { createMineAudio, MINE_PLAY_URLS, MINE_URLS } from './mineAudio';

class FakeParam {
	value = 0;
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
	args: number[] = [];
	startedAt: number | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(when = 0, ...args: number[]) {
		this.args = args;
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
		const duration = url.includes('arm') ? 0.486 : 0.465;
		return Promise.resolve({ url, duration });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const ear: Ear = {
	eye: { x: 0, y: 1.6, z: 0 },
	target: { x: 0, y: 1.6, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('createMineAudio (#3458)', () => {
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

	it('warms every clip and plays plant centred and arm panned onto out (never outside)', async () => {
		const audio = createMineAudio({
			bus: () => ({
				ctx: ctx as unknown as AudioContext,
				out: out as unknown as AudioNode,
				outside: outside as unknown as AudioNode
			})
		});
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual(Object.values(MINE_PLAY_URLS).map((u) => u.ogg));

		ctx.currentTime = 2;
		audio.step({ mines: { planted: true } }, ear);
		expect(ctx.sources).toHaveLength(1);
		const plant = ctx.sources[0]!;
		expect(plant.buffer!.url).toBe(MINE_URLS.earth_mine_plant.ogg);
		expect(plant.startedAt).toBe(2);
		const plantEnv = plant.connected[0] as FakeGain;
		expect(plantEnv.connected).toEqual([out]);
		expect(plantEnv.gain.events[0]).toEqual(['set', 0, 2]);
		expect(plantEnv.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(mineGain('earth_mine_plant'), 9),
			expect.closeTo(2 + MINE_SOUND.fadeInS, 9)
		]);
		expect(plantEnv.gain.events.at(-1)).toEqual(['ramp', 0, expect.closeTo(2.465, 6)]);

		ctx.currentTime = 3;
		const at = { x: 8, y: 1.6, z: 0 };
		audio.step({ mines: { armed: [at] } }, ear);
		expect(ctx.sources).toHaveLength(2);
		const arm = ctx.sources[1]!;
		expect(arm.buffer!.url).toBe(MINE_URLS.earth_mine_arm.ogg);
		const armEnv = arm.connected[0] as FakeGain;
		const pan = armEnv.connected[0] as FakePanner;
		const expected = mineArmVoice(at, ear)!;
		expect(pan.pan.value).toBeCloseTo(expected.pan, 6);
		expect(pan.connected).toEqual([out]);
		expect(armEnv.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(expected.gain, 9),
			expect.closeTo(3 + MINE_SOUND.fadeInS, 9)
		]);
		expect(armEnv.gain.events.at(-1)).toEqual(['ramp', 0, expect.closeTo(3.486, 6)]);

		arm.onended!();
		expect(arm.disconnected).toBe(true);
		expect(armEnv.disconnected).toBe(true);
		expect(pan.disconnected).toBe(true);
	});

	it('plays the slowed stretch of the disc as a mine is taken, faded out by its end', async () => {
		const audio = createMineAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		ctx.currentTime = 4;
		audio.step({ hand: { picked: 'mine' } }, ear);
		expect(ctx.sources).toHaveLength(1);
		const disc = ctx.sources[0]!;
		expect(disc.buffer!.url).toBe(MINE_PLAY_URLS.boombox_disc_insert.ogg);
		expect(disc.playbackRate.value).toBe(MINE_PICKUP.rate);
		expect([disc.startedAt, ...disc.args]).toEqual([4, 0, MINE_PICKUP.take]);
		const env = disc.connected[0] as FakeGain;
		expect(env.connected).toEqual([out]);
		expect(env.gain.events.at(-1)).toEqual(['ramp', 0, expect.closeTo(4.425, 6)]);
	});

	it('skips out-of-range arming, suspended contexts, missing bus, and stops active voices on reset', async () => {
		const noBus = createMineAudio({ bus: () => null });
		noBus.step({ mines: { planted: true } }, ear);
		expect(ctx.sources).toHaveLength(0);

		const audio = createMineAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		// Not decoded yet.
		audio.step({ mines: { planted: true } }, ear);
		expect(ctx.sources).toHaveLength(0);
		await settle();
		await settle();

		audio.step({ mines: { armed: [{ x: 200, y: 0, z: 0 }] } }, ear);
		expect(ctx.sources).toHaveLength(0);

		ctx.state = 'suspended';
		audio.step({ mines: { planted: true } }, ear);
		expect(ctx.sources).toHaveLength(0);

		ctx.state = 'running';
		ctx.currentTime = 5;
		audio.step({ mines: { armed: [{ x: 0, y: 0, z: 2 }] } }, ear);
		expect(ctx.sources).toHaveLength(1);
		ctx.currentTime = 5.1;
		audio.stop();
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(5.1 + MINE_SOUND.fadeOutS * 2, 6);
	});

	it('falls back to AAC when Vorbis is unavailable', async () => {
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return '';
				}
			}
		);
		const audio = createMineAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual(Object.values(MINE_PLAY_URLS).map((u) => u.aac));
		audio.step({ mines: { planted: true } }, ear);
		expect(ctx.sources[0]!.buffer!.url).toBe(MINE_URLS.earth_mine_plant.aac);
	});
});
