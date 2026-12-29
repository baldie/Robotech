import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CYCLONE_WARNING, warningGain } from '../core/audio/cycloneWarning';
import { WARNING_URLS, createCycloneWarningAudio } from './cycloneWarningAudio';

function fakeContext(state: AudioContextState = 'running') {
	const started: { url: string; args: number[]; rate: number; level: number; filtered: boolean }[] =
		[];
	const ctx = {
		state,
		currentTime: 10,
		decodeAudioData: vi.fn(async (data: { url: string }) => data),
		createBufferSource: () => {
			let to: { gain?: { set: number }; next?: { gain: { set: number } } } = {};
			const s = {
				buffer: null as { url: string } | null,
				playbackRate: { value: 1 },
				connect: (node: typeof to) => (to = node),
				disconnect: () => {},
				start: (...args: number[]) =>
					started.push({
						url: s.buffer!.url,
						args,
						rate: s.playbackRate.value,
						level: (to.gain ?? to.next!.gain).set,
						filtered: !to.gain
					})
			};
			return s;
		},
		createGain: () => {
			const gain = {
				set: 0,
				setValueAtTime: (v: number) => (gain.set = v),
				linearRampToValueAtTime: () => {}
			};
			return { gain, connect: () => {}, disconnect: () => {} };
		},
		createBiquadFilter: () => {
			const f = {
				type: '',
				frequency: { value: 0 },
				next: undefined as unknown,
				connect: (node: unknown) => (f.next = node),
				disconnect: () => {}
			};
			return f;
		}
	};
	return {
		ctx: ctx as unknown as AudioContext,
		out: {} as AudioNode,
		started,
		decoded: ctx.decodeAudioData
	};
}

describe('createCycloneWarningAudio (#3462, #3737)', () => {
	beforeEach(() => {
		vi.stubGlobal('Audio', function () {
			return { canPlayType: () => 'probably' };
		});
		vi.stubGlobal('fetch', async (url: string) => ({
			ok: true,
			arrayBuffer: async () => ({ url })
		}));
	});
	afterEach(() => void vi.unstubAllGlobals());

	async function ready(state?: AudioContextState) {
		const { ctx, out, started, decoded } = fakeContext(state);
		const audio = createCycloneWarningAudio({ bus: () => ({ ctx, out }) as never });
		audio.warm();
		audio.warm();
		await vi.waitFor(() => expect(decoded).toHaveBeenCalledTimes(Object.keys(WARNING_URLS).length));
		await new Promise((r) => setTimeout(r));
		return { audio, started };
	}

	it('does not fetch the tram chime, plays a lower softer pulse when nearly empty, and keeps scrape + alarm when badly hurt', async () => {
		expect(WARNING_URLS).not.toHaveProperty('arrival_and_departure_chime');
		const { audio, started } = await ready();
		audio.step({ cells: { low: true } });
		const [low] = CYCLONE_WARNING.low;
		expect(started).toEqual([
			{
				url: WARNING_URLS.veritech_damage_warning.ogg,
				args: [10, low.from, low.take],
				rate: low.rate,
				level: warningGain(low),
				filtered: false
			}
		]);
		expect(started[0]!.rate).toBeLessThan(1);
		started.length = 0;
		audio.step({ armour: { hurt: true, last: true } });
		expect(started.map((s) => s.url)).toEqual([
			WARNING_URLS.car_scrape_1.ogg,
			WARNING_URLS.veritech_damage_warning.ogg
		]);
		expect(started.every((s) => !s.filtered)).toBe(true);
	});

	it('says nothing at any other step, nor with the sound suspended', async () => {
		const { audio, started } = await ready();
		audio.step({ cells: { dry: true }, armour: { hurt: true } });
		audio.step({});
		const hidden = await ready('suspended');
		hidden.audio.step({ cells: { low: true } });
		expect([...started, ...hidden.started]).toEqual([]);
	});
});
