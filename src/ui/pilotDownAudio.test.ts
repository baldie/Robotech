import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PILOT_DOWN_SOUND, pilotDownGain } from '../core/audio/pilotDown';
import { PILOT_DOWN_URLS, createPilotDownAudio } from './pilotDownAudio';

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
		const duration = url.includes('down_2') ? 1.315 : 1.216;
		return Promise.resolve({ url, duration });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createPilotDownAudio (#3461)', () => {
	let ctx: FakeContext;
	let out: FakeNode;
	let own: FakeNode;
	let outside: FakeNode;
	let fetched: string[];

	beforeEach(() => {
		ctx = new FakeContext();
		out = new FakeNode();
		own = new FakeNode();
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

	it('warms both takes and plays onto own (past MIA hush, never out or outside) with click-free fades', async () => {
		const audio = createPilotDownAudio({
			bus: () => ({
				ctx: ctx as unknown as AudioContext,
				out: out as unknown as AudioNode,
				own: own as unknown as AudioNode,
				outside: outside as unknown as AudioNode
			})
		});
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual([
			PILOT_DOWN_URLS.earth_pilot_down_1.ogg,
			PILOT_DOWN_URLS.earth_pilot_down_2.ogg
		]);

		ctx.currentTime = 5;
		expect(audio.play(false)).toBe(true);
		expect(ctx.sources).toHaveLength(1);
		const [source] = ctx.sources;
		expect(source!.buffer!.url).toBe(PILOT_DOWN_URLS.earth_pilot_down_1.ogg);
		expect(source!.startedAt).toBe(5);
		const env = source!.connected[0] as FakeGain;
		expect(env.connected).toEqual([own]);
		expect(env.gain.events[0]).toEqual(['set', 0, 5]);
		expect(env.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(pilotDownGain('earth_pilot_down_1', false), 9),
			expect.closeTo(5 + PILOT_DOWN_SOUND.fadeInS, 9)
		]);
		expect(env.gain.events.at(-1)).toEqual(['ramp', 0, expect.closeTo(6.216, 6)]);

		source!.onended!();
		expect(source!.disconnected).toBe(true);
		expect(env.disconnected).toBe(true);
	});

	it('alternates takes across deaths even after stop() on retry, and plays quieter under a blast', async () => {
		const audio = createPilotDownAudio({
			bus: () => ({
				ctx: ctx as unknown as AudioContext,
				out: out as unknown as AudioNode,
				own: own as unknown as AudioNode
			})
		});
		audio.warm();
		await settle();
		await settle();

		ctx.currentTime = 1;
		expect(audio.play(false)).toBe(true);
		ctx.currentTime = 1.4;
		audio.stop();
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(1.4 + PILOT_DOWN_SOUND.fadeOutS * 2, 6);

		ctx.currentTime = 3;
		expect(audio.play(true)).toBe(true);
		expect(ctx.sources[1]!.buffer!.url).toBe(PILOT_DOWN_URLS.earth_pilot_down_2.ogg);
		const env2 = ctx.sources[1]!.connected[0] as FakeGain;
		expect(env2.gain.events[1]![1]).toBeCloseTo(pilotDownGain('earth_pilot_down_2', true), 9);

		ctx.currentTime = 6;
		expect(audio.play(false)).toBe(true);
		expect(ctx.sources[2]!.buffer!.url).toBe(PILOT_DOWN_URLS.earth_pilot_down_1.ogg);
	});

	it('falls back to out when own is absent, and returns false without a bus, before decode, or while suspended', async () => {
		const noBus = createPilotDownAudio({ bus: () => null });
		expect(noBus.play(false)).toBe(false);

		const audio = createPilotDownAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		// Not decoded yet.
		expect(audio.play(false)).toBe(false);
		await settle();
		await settle();

		ctx.state = 'suspended';
		expect(audio.play(false)).toBe(false);

		ctx.state = 'running';
		expect(audio.play(false)).toBe(true);
		const env = ctx.sources[0]!.connected[0] as FakeGain;
		expect(env.connected).toEqual([out]);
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
		const audio = createPilotDownAudio({
			bus: () => ({
				ctx: ctx as unknown as AudioContext,
				out: out as unknown as AudioNode,
				own: own as unknown as AudioNode
			})
		});
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual([
			PILOT_DOWN_URLS.earth_pilot_down_1.aac,
			PILOT_DOWN_URLS.earth_pilot_down_2.aac
		]);
		expect(audio.play(false)).toBe(true);
		expect(ctx.sources[0]!.buffer!.url).toBe(PILOT_DOWN_URLS.earth_pilot_down_1.aac);
	});
});
