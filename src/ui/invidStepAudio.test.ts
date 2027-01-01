import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INVID_STEP_AUDIO, type InvidStepPlay } from '../core/audio/invidSteps';
import { createInvidStepAudio, INVID_STEP_URLS, lazySfx } from './invidStepAudio';
import { wireInvidStepAudio } from './invidStepAudio.wire';
import { lazySfxFiles } from './lazySfxFiles';
import type { SoundFrameCtx, SoundWireDeps } from './soundWire';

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
	gain = new FakeParam();
	pan = new FakeParam();
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
	disconnect() {
		this.disconnected = true;
	}
}
class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	playbackRate = new FakeParam();
	started: [number, number, number | undefined] | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(t: number, offset = 0, duration?: number) {
		this.started = [t, offset, duration];
	}
	stop(when = 0) {
		this.stoppedAt = when;
	}
	get env() {
		return this.connected[0] as FakeNode;
	}
	get panner() {
		return this.env.connected[0] as FakeNode;
	}
}
class FakeContext {
	state = 'running';
	currentTime = 2;
	sources: FakeSource[] = [];
	createGain = () => new FakeNode();
	createStereoPanner = () => new FakeNode();
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData = (data: { url: string }) => Promise.resolve({ url: data.url, duration: 0.765 });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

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
			canPlayType = () => 'probably';
		}
	);
	vi.stubGlobal('fetch', (url: string) => {
		fetched.push(url);
		return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ url }) });
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const engine = () => ({
	bus: () => ({
		ctx: ctx as unknown as AudioContext,
		out: out as unknown as AudioNode,
		outside: outside as unknown as AudioNode
	})
});

const stepPlay = (more: Partial<InvidStepPlay> = {}): InvidStepPlay => ({
	kind: 'enforcer',
	clip: 'invid_step',
	gain: 1.5,
	pan: 0.4,
	rate: 0.85,
	offset: 0,
	...more
});

describe('ui/invidStepAudio (#4382)', () => {
	it('registers invid_step.ogg and invid_step.m4a with lazySfxFiles', () => {
		expect(lazySfx).toBe(INVID_STEP_URLS);
		const files = lazySfxFiles();
		expect(files['invid_step.ogg']).toBe(INVID_STEP_URLS.invid_step.ogg);
		expect(files['invid_step.m4a']).toBe(INVID_STEP_URLS.invid_step.aac);
	});

	it('plays invid_step onto the outside bus with exact offset, rate, pan and fade envelope', async () => {
		const audio = createInvidStepAudio(engine());
		audio.warm();
		await settle();
		expect(audio.ready).toBe(true);
		expect(fetched).toEqual([INVID_STEP_URLS.invid_step.ogg]);

		audio.play([stepPlay({ kind: 'soldier', rate: 1.12, pan: -0.35, duration: 0.45, gain: 0.8 })]);
		expect(ctx.sources).toHaveLength(1);
		const src = ctx.sources[0]!;
		expect(src.buffer?.url).toBe(INVID_STEP_URLS.invid_step.ogg);
		expect(src.started).toEqual([2, 0, 0.45]);
		expect(src.playbackRate.value).toBeCloseTo(1.12, 6);
		expect(src.panner.pan.value).toBeCloseTo(-0.35, 6);
		expect(src.panner.connected).toContain(outside);
		expect(audio.heard).toEqual({ played: 1, sounding: 1 });

		src.onended?.();
		expect(audio.heard).toEqual({ played: 1, sounding: 0 });
		expect(src.disconnected).toBe(true);
	});

	it('caps simultaneous voices, displacing the quietest when louder and fading out cleanly on stop', async () => {
		const audio = createInvidStepAudio(engine(), { lowPower: true });
		expect(INVID_STEP_AUDIO.voices.lowPower).toBe(1);
		audio.warm();
		await settle();

		audio.play([stepPlay({ gain: 0.5 })]);
		expect(ctx.sources).toHaveLength(1);
		// Quieter step is dropped at the cap.
		audio.play([stepPlay({ gain: 0.3 })]);
		expect(ctx.sources).toHaveLength(1);
		// Louder step evicts the quietest voice cleanly.
		audio.play([stepPlay({ gain: 1.2 })]);
		expect(ctx.sources).toHaveLength(2);
		expect(ctx.sources[0]!.stoppedAt).not.toBeNull();
		expect(audio.heard.sounding).toBe(1);

		audio.stop();
		expect(ctx.sources[1]!.stoppedAt).not.toBeNull();
		expect(audio.heard.sounding).toBe(0);
	});

	it('falls back to AAC when Vorbis fetch fails', async () => {
		vi.stubGlobal('fetch', (url: string) => {
			fetched.push(url);
			if (url === INVID_STEP_URLS.invid_step.ogg)
				return Promise.resolve({ ok: false, status: 404 });
			return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve({ url }) });
		});
		const audio = createInvidStepAudio(engine());
		audio.warm();
		await settle();
		await settle();
		expect(audio.ready).toBe(true);
		expect(fetched).toEqual([INVID_STEP_URLS.invid_step.ogg, INVID_STEP_URLS.invid_step.aac]);
	});

	it('wires only on Earth, warms when non-Scout Invid can appear, and stops on pause or reset', async () => {
		const makeDeps = (onEarth: boolean): SoundWireDeps => ({
			engine: engine() as unknown as SoundWireDeps['engine'],
			search: '',
			onEarth,
			lowPower: () => false
		});

		// Off Earth (Macross City / Space): never fetches or plays.
		const off = wireInvidStepAudio(makeDeps(false));
		off.play([stepPlay()]);
		await settle();
		expect(fetched).toEqual([]);

		// On Earth: warms when Soldiers, Shock Troopers or Enforcers are enabled.
		const on = wireInvidStepAudio(makeDeps(true));
		const frame = (paused: boolean) =>
			({
				run: { waves: null },
				rules: { scouts: { soldiers: true } },
				paused,
				ended: null
			}) as unknown as SoundFrameCtx;
		on.frame?.(frame(false));
		await settle();
		await settle();
		expect(fetched).toContain(INVID_STEP_URLS.invid_step.ogg);

		on.play([stepPlay()]);
		expect(ctx.sources).toHaveLength(1);
		on.frame?.(frame(true));
		expect(ctx.sources[0]!.stoppedAt).not.toBeNull();

		on.play([stepPlay()]);
		expect(ctx.sources).toHaveLength(2);
		on.reset?.();
		expect(ctx.sources[1]!.stoppedAt).not.toBeNull();
	});
});
