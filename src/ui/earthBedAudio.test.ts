import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loops from '../../assets/audio/sfx/loops.json';
import { earthBedGain } from '../core/audio/earthBed';
import type { EngineAudio } from './engineAudio';
import { createEarthBedAudio, EARTH_BED_URLS } from './earthBedAudio';
import wireEarthBedAudio from './earthBedAudio.wire';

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

function setup({ canPlayOgg = true, decodeFailFirst = false, level = 1 } = {}) {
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
	let hasBus = true;
	const engine = {
		bus: () => (hasBus ? { ctx, out, outside } : null)
	} as unknown as Pick<EngineAudio, 'bus'>;
	return {
		audio: createEarthBedAudio(engine, { level }),
		ctx,
		sources,
		gains,
		out,
		outside,
		setBus(on: boolean) {
			hasBus = on;
		}
	};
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

describe('createEarthBedAudio (#3689)', () => {
	it('fetches nothing while inactive and starts fetching when Earth is active', () => {
		const { audio, sources } = setup();
		audio.frame(false, 0);
		expect(asked).not.toHaveBeenCalled();
		expect(sources).toHaveLength(0);
		audio.frame(true, 0);
		expect(asked).toHaveBeenCalledTimes(1);
		expect(asked).toHaveBeenCalledWith(EARTH_BED_URLS.earth_ambiance_loop.ogg);
	});

	it("loops David's file inside its guards on the outside bus, ducks in the storm, and stops cleanly when paused or left", async () => {
		const { audio, sources, gains, outside } = setup();
		audio.frame(true, 0);
		await settle();
		audio.frame(true, 0);
		// Repeated identical frames do not schedule redundant glides or extra voices.
		audio.frame(true, 0);
		expect(sources).toHaveLength(1);
		expect(audio.playing).toBe(true);
		const [src] = sources;
		const { start, end } = loops.earth_ambiance_loop;
		expect([src!.loop, src!.loopStart, src!.loopEnd, src!.offset]).toEqual([
			true,
			start,
			end,
			start
		]);
		expect(gains[0]!.to).toBe(outside);
		expect(gains[0]!.gain.targets).toEqual([earthBedGain(true, 0)]);

		// Riding into the sandstorm ducks the bed smoothly on the same voice.
		audio.frame(true, 1);
		expect(sources).toHaveLength(1);
		expect(gains[0]!.gain.targets).toEqual([earthBedGain(true, 0), earthBedGain(true, 1)]);

		// Pausing or leaving fades out and releases the voice.
		audio.frame(false, 0);
		expect(audio.playing).toBe(false);
		expect(gains[0]!.gain.targets.at(-1)).toBe(0);
		expect(src!.stoppedAt).not.toBeNull();
		src!.onended?.();
		expect(src!.disconnected).toBe(true);
		expect(gains[0]!.disconnected).toBe(true);

		// Resuming starts a fresh voice without re-fetching.
		audio.frame(true, 0);
		expect(audio.playing).toBe(true);
		expect(sources).toHaveLength(2);
		expect(asked).toHaveBeenCalledTimes(1);
	});

	it('falls back to AAC when Vorbis is unavailable or fails to decode', async () => {
		const safari = setup({ canPlayOgg: false });
		safari.audio.frame(true, 0);
		await settle();
		expect(asked).toHaveBeenCalledWith(EARTH_BED_URLS.earth_ambiance_loop.aac);

		asked.mockClear();
		const fallback = setup({ canPlayOgg: true, decodeFailFirst: true });
		fallback.audio.frame(true, 0);
		await settle();
		await settle();
		expect(asked.mock.calls.map(([u]) => u)).toEqual([
			EARTH_BED_URLS.earth_ambiance_loop.ogg,
			EARTH_BED_URLS.earth_ambiance_loop.aac
		]);
		fallback.audio.frame(true, 0);
		expect(fallback.sources).toHaveLength(1);
	});

	it('starts nothing while the AudioContext is suspended', async () => {
		const { audio, ctx, sources } = setup();
		ctx.state = 'suspended';
		audio.frame(true, 0);
		await settle();
		audio.frame(true, 0);
		expect(sources).toHaveLength(0);
		ctx.state = 'running';
		audio.frame(true, 0);
		expect(sources).toHaveLength(1);
	});
});

describe('wireEarthBedAudio (#3689)', () => {
	it('does nothing outside Earth (Macross City and space never fetch it)', () => {
		const { ctx, out, outside } = setup();
		const wire = wireEarthBedAudio({
			engine: { bus: () => ({ ctx, out, outside }) } as never,
			search: '',
			onEarth: false,
			lowPower: () => false
		});
		expect(wire).toEqual({});
		expect(asked).not.toHaveBeenCalled();
	});

	it('stays silent when ?ambience=off is set', () => {
		const { ctx, out, outside } = setup();
		const wire = wireEarthBedAudio({
			engine: { bus: () => ({ ctx, out, outside }) } as never,
			search: '?ambience=off',
			onEarth: true,
			lowPower: () => false
		});
		expect(wire).toEqual({});
	});

	it('pauses with the game and stops on end, leaving Earth, or reset', async () => {
		const { ctx, out, outside, sources } = setup();
		const wire = wireEarthBedAudio({
			engine: { bus: () => ({ ctx, out, outside }) } as never,
			search: '',
			onEarth: true,
			lowPower: () => false
		});
		const frame = (over: {
			inCity?: boolean;
			paused?: boolean;
			ended?: number | null;
			stormWind?: number | null;
		}) =>
			wire.frame?.({
				inCity: true,
				paused: false,
				ended: null,
				stormWind: 0,
				...over
			} as never);

		// Starts loading and playing once active on Earth.
		frame({});
		await settle();
		frame({});
		await settle();
		frame({});
		expect(sources).toHaveLength(1);
		expect(sources[0]!.stoppedAt).toBeNull();

		// Pausing stops it.
		frame({ paused: true });
		expect(sources[0]!.stoppedAt).not.toBeNull();

		// Resuming brings it back.
		frame({ paused: false });
		expect(sources).toHaveLength(2);
		expect(sources[1]!.stoppedAt).toBeNull();

		// Leaving Earth (!inCity) stops it.
		frame({ inCity: false });
		expect(sources[1]!.stoppedAt).not.toBeNull();

		// Returning and then ending the run stops it.
		frame({ inCity: true });
		expect(sources).toHaveLength(3);
		frame({ ended: 1234 });
		expect(sources[2]!.stoppedAt).not.toBeNull();

		// Reset stops an active bed.
		frame({ ended: null });
		expect(sources).toHaveLength(4);
		wire.reset?.();
		expect(sources[3]!.stoppedAt).not.toBeNull();
	});
});
