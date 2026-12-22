import { describe, expect, it, vi } from 'vitest';
import { CASINGS } from '../core/audio/casings';
import { createCasingsAudio, SHELL_URLS } from './casingsAudio';

function fakeContext(currentTime = 10) {
	const sources: {
		buffer: AudioBuffer | null;
		playbackRate: { value: number };
		connect: ReturnType<typeof vi.fn>;
		disconnect: ReturnType<typeof vi.fn>;
		start: ReturnType<typeof vi.fn>;
		onended: (() => void) | null;
	}[] = [];
	const filters: {
		type: string;
		frequency: { value: number };
		connect: ReturnType<typeof vi.fn>;
		disconnect: ReturnType<typeof vi.fn>;
	}[] = [];
	const ctx = {
		currentTime,
		decodeAudioData: vi.fn(async () => ({ duration: 2 }) as AudioBuffer),
		createBufferSource: vi.fn(() => {
			const s = {
				buffer: null as AudioBuffer | null,
				playbackRate: { value: 1 },
				connect: vi.fn(),
				disconnect: vi.fn(),
				start: vi.fn(),
				onended: null as (() => void) | null
			};
			sources.push(s);
			return s;
		}),
		createBiquadFilter: vi.fn(() => {
			const f = {
				type: 'peaking',
				frequency: { value: 350 },
				connect: vi.fn(),
				disconnect: vi.fn()
			};
			filters.push(f);
			return f;
		}),
		createGain: vi.fn(() => ({ gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }))
	};
	return { ctx: ctx as unknown as AudioContext, raw: ctx, sources, filters };
}

async function ready(bus: () => unknown, lowPower: boolean) {
	const fetchMock = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
	vi.stubGlobal('fetch', fetchMock);
	const audio = createCasingsAudio({ bus } as never, {
		lowPower,
		random: () => 0.5,
		canPlayOgg: () => true
	});
	await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
	await new Promise((r) => setTimeout(r, 0));
	return { audio, fetchMock };
}

describe('createCasingsAudio (#2310)', () => {
	const strike = { at: { x: 0, y: 0, z: 0 }, speed: 6, first: true };
	const bounce = { ...strike, first: false };

	it("fetches David's two recordings as OGG", async () => {
		const { ctx } = fakeContext();
		const { fetchMock } = await ready(() => ({ ctx, out: {} }), false);
		expect(fetchMock.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
			SHELL_URLS.shells_1.ogg,
			SHELL_URLS.shells_2.ogg
		]);
		vi.unstubAllGlobals();
	});

	it('plays one clatter per first strike, none for bounces, up to the voice cap', async () => {
		const { ctx, raw, sources } = fakeContext(10);
		const out = {} as AudioNode;
		const { audio } = await ready(() => ({ ctx, out, outside: out }), true);

		audio.strikes([strike, bounce, bounce], 'concrete', 4);
		expect(sources).toHaveLength(1);
		expect(sources[0]!.start).toHaveBeenCalledWith(10);
		const clips = new Set([sources[0]!.buffer]);

		// Past the low-power cap, the rest of the frame's strikes are dropped.
		audio.strikes(Array(10).fill(strike), 'concrete', 4);
		expect(sources).toHaveLength(CASINGS.voices.lowPower);

		// Once those have rung out, new strikes are heard again.
		raw.currentTime = 13;
		audio.strikes([strike], 'concrete', 4);
		expect(sources).toHaveLength(CASINGS.voices.lowPower + 1);
		for (const s of sources) clips.add(s.buffer);
		expect(clips.size).toBe(2);

		sources[0]!.onended!();
		expect(sources[0]!.disconnect).toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it('muffles a clatter on grass', async () => {
		const { ctx, filters } = fakeContext();
		const { audio } = await ready(() => ({ ctx, out: {} }), false);
		audio.strikes([strike], 'grass', 4);
		expect(filters).toHaveLength(1);
		expect(filters[0]!.type).toBe('lowpass');
		expect(filters[0]!.frequency.value).toBe(CASINGS.grassLowpassHz);
		vi.unstubAllGlobals();
	});

	it('is silent with the pod too high above the floor', async () => {
		const { ctx, sources } = fakeContext();
		const { audio } = await ready(() => ({ ctx, out: {} }), false);
		audio.strikes([strike], 'concrete', Infinity);
		expect(sources).toHaveLength(0);
		vi.unstubAllGlobals();
	});
});
