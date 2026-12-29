import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loops from '../../assets/audio/sfx/loops.json';
import { windGain } from '../core/audio/wind';
import type { EngineAudio } from './engineAudio';
import { createWindAudio, WIND_URLS } from './windAudio';

class Param {
	value = 0;
	targets: number[] = [];
	setValueAtTime(v: number) {
		this.value = v;
	}
	cancelScheduledValues() {}
	setTargetAtTime(v: number) {
		this.targets.push(v);
	}
}

class Node {
	to: unknown = null;
	disconnected = false;
	connect<T>(to: T): T {
		this.to = to;
		return to;
	}
	disconnect() {
		this.to = null;
		this.disconnected = true;
	}
}

class Gain extends Node {
	gain = new Param();
}

class Source extends Node {
	buffer: unknown = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	offset = NaN;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(_when?: number, offset = 0) {
		this.offset = offset;
	}
	stop(t: number) {
		this.stoppedAt = t;
	}
}

function setup({ canPlayOgg = true, decodeFailFirst = false } = {}) {
	const sources: Source[] = [];
	const gains: Gain[] = [];
	const out = new Node();
	const outside = new Node();
	let decodeCalls = 0;
	const ctx = {
		state: 'running',
		currentTime: 1,
		createGain() {
			const g = new Gain();
			gains.push(g);
			return g;
		},
		createBufferSource() {
			const s = new Source();
			sources.push(s);
			return s;
		},
		decodeAudioData: vi.fn((raw: unknown) => {
			decodeCalls++;
			if (decodeFailFirst && decodeCalls === 1) return Promise.reject(new Error('bad codec'));
			return Promise.resolve({ decodedFrom: raw });
		})
	};
	vi.stubGlobal(
		'Audio',
		class {
			canPlayType() {
				return canPlayOgg ? 'probably' : '';
			}
		}
	);
	const engine = { bus: () => ({ ctx, out, outside }) } as unknown as Pick<EngineAudio, 'bus'>;
	return { audio: createWindAudio(engine), ctx, sources, gains, out, outside };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const asked = vi.fn((url: string) =>
	Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) })
);

beforeEach(() => {
	asked.mockClear();
	vi.stubGlobal('fetch', asked);
});

afterEach(() => vi.unstubAllGlobals());

describe('createWindAudio (#3464)', () => {
	it('fetches nothing in town and starts fetching once wind rises', () => {
		const { audio, sources } = setup();
		audio.frame(0);
		expect(asked).not.toHaveBeenCalled();
		expect(sources).toHaveLength(0);
		audio.frame(0.3);
		expect(asked).toHaveBeenCalledTimes(1);
		expect(asked).toHaveBeenCalledWith(WIND_URLS.earth_storm_loop.ogg);
	});

	it("loops David's file inside its guards on the outside bus, rises and falls on one voice, and lets go in town", async () => {
		const { audio, sources, gains, outside } = setup();
		audio.frame(0.5);
		await settle();
		audio.frame(0.5);
		audio.frame(1);
		expect(sources).toHaveLength(1);
		const [src] = sources;
		const { start, end } = loops.earth_storm_loop;
		expect([src!.loop, src!.loopStart, src!.loopEnd, src!.offset]).toEqual([
			true,
			start,
			end,
			start
		]);
		expect(gains[0]!.to).toBe(outside);
		expect(gains[0]!.gain.targets).toEqual([windGain(0.5), windGain(1)]);

		audio.frame(0);
		expect(gains[0]!.gain.targets.at(-1)).toBe(0);
		expect(src!.stoppedAt).not.toBeNull();
		src!.onended?.();
		expect(src!.disconnected).toBe(true);
		expect(gains[0]!.disconnected).toBe(true);
	});

	it('falls back to AAC when Vorbis is unavailable or fails to decode', async () => {
		const safari = setup({ canPlayOgg: false });
		safari.audio.frame(0.5);
		await settle();
		expect(asked).toHaveBeenCalledWith(WIND_URLS.earth_storm_loop.aac);

		asked.mockClear();
		const fallback = setup({ canPlayOgg: true, decodeFailFirst: true });
		fallback.audio.frame(0.5);
		await settle();
		await settle();
		expect(asked.mock.calls.map(([u]) => u)).toEqual([
			WIND_URLS.earth_storm_loop.ogg,
			WIND_URLS.earth_storm_loop.aac
		]);
		fallback.audio.frame(0.5);
		expect(fallback.sources).toHaveLength(1);
	});

	it('starts nothing while the AudioContext is suspended', async () => {
		const { audio, ctx, sources } = setup();
		ctx.state = 'suspended';
		audio.frame(0.8);
		await settle();
		audio.frame(0.8);
		expect(sources).toHaveLength(0);
		ctx.state = 'running';
		audio.frame(0.8);
		expect(sources).toHaveLength(1);
	});
});
