import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHOP_URLS, createShopAudio } from './shopAudio';
import { SHOP_SOUND } from '../core/audio/shop';

interface FakeSource {
	buffer: AudioBuffer | null;
	start: ReturnType<typeof vi.fn>;
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
	onended: (() => void) | null;
}

function makeFakeContext() {
	const sources: FakeSource[] = [];
	const gains: {
		gain: { value: number };
		connect: ReturnType<typeof vi.fn>;
		disconnect: ReturnType<typeof vi.fn>;
	}[] = [];
	const ctx = {
		state: 'running' as AudioContextState,
		decodeAudioData: vi.fn(
			async (buf: ArrayBuffer) =>
				({
					duration: 0.5,
					byteLength: buf.byteLength
				}) as unknown as AudioBuffer
		),
		createBufferSource: vi.fn(() => {
			const s: FakeSource = {
				buffer: null,
				start: vi.fn(),
				connect: vi.fn(),
				disconnect: vi.fn(),
				onended: null
			};
			sources.push(s);
			return s as unknown as AudioBufferSourceNode;
		}),
		createGain: vi.fn(() => {
			const g = {
				gain: { value: 1 },
				connect: vi.fn(),
				disconnect: vi.fn()
			};
			gains.push(g);
			return g as unknown as GainNode;
		})
	} as unknown as AudioContext;
	const out = {} as AudioNode;
	return { ctx, out, sources, gains };
}

describe('createShopAudio', () => {
	const origAudio = globalThis.Audio;
	const origFetch = globalThis.fetch;

	beforeEach(() => {
		globalThis.Audio = vi.fn(function () {
			return { canPlayType: () => 'probably' };
		}) as unknown as typeof Audio;
		globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
			const s = String(url);
			const len = s === SHOP_URLS.purchase_completed.ogg ? 100 : 200;
			return {
				ok: true,
				status: 200,
				arrayBuffer: async () => new ArrayBuffer(len)
			} as Response;
		}) as unknown as typeof fetch;
	});

	afterEach(() => {
		globalThis.Audio = origAudio;
		globalThis.fetch = origFetch;
		vi.restoreAllMocks();
	});

	it('plays purchase_completed once on bought and purchase_failed once on short refusal', async () => {
		const { ctx, out, sources, gains } = makeFakeContext();
		const audio = createShopAudio({ bus: () => ({ ctx, out }) });
		audio.warm();
		await vi.waitFor(() => expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2));

		audio.step({ bought: 'armour' });
		expect(sources).toHaveLength(1);
		expect(sources[0]!.start).toHaveBeenCalledTimes(1);
		expect((sources[0]!.buffer as unknown as { byteLength: number }).byteLength).toBe(100);
		expect(gains[0]!.gain.value).toBe(SHOP_SOUND.completedGain);

		audio.step({ refused: { item: 'armour', why: 'short' } });
		expect(sources).toHaveLength(2);
		expect(sources[1]!.start).toHaveBeenCalledTimes(1);
		expect((sources[1]!.buffer as unknown as { byteLength: number }).byteLength).toBe(200);
		expect(gains[1]!.gain.value).toBe(SHOP_SOUND.failedGain);
	});

	it('stays silent when store event is absent, ready, or non-short refusal', async () => {
		const { ctx, out, sources } = makeFakeContext();
		const audio = createShopAudio({ bus: () => ({ ctx, out }) });
		audio.warm();
		await vi.waitFor(() => expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2));

		audio.step(undefined);
		audio.step({ ready: true });
		audio.step({ refused: { item: 'armour', why: 'full' } });
		audio.step({ refused: { item: 'armour', why: 'closed' } });
		audio.step({ refused: { item: 'armour', why: 'maxed' } });
		expect(sources).toHaveLength(0);
	});
});
