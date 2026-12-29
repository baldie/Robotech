import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CYCLONE_WARNING, warningGain } from '../core/audio/cycloneWarning';
import { WARNING_URLS, createCycloneWarningAudio } from './cycloneWarningAudio';

function fakeContext(state: AudioContextState = 'running') {
	const started: { url: string; args: number[]; level: number }[] = [];
	const voices: {
		stopped: number | null;
		cancelled: number | null;
		target: number | null;
		lastSet: number;
	}[] = [];
	const ctx = {
		state,
		currentTime: 10,
		decodeAudioData: vi.fn(async (data: { url: string }) => data),
		createBufferSource: () => {
			let to = { gain: { set: 0, record: null as (typeof voices)[number] | null } };
			const record = {
				stopped: null as number | null,
				cancelled: null as number | null,
				target: null as number | null,
				lastSet: 0
			};
			voices.push(record);
			const s = {
				buffer: null as { url: string } | null,
				connect: (node: typeof to) => {
					to = node;
					to.gain.record = record;
				},
				disconnect: () => {},
				start: (...args: number[]) =>
					started.push({ url: s.buffer!.url, args, level: to.gain.set }),
				stop: (when?: number) => {
					record.stopped = when ?? 0;
				}
			};
			return s;
		},
		createGain: () => {
			const gain = {
				value: 0,
				set: 0,
				record: null as (typeof voices)[number] | null,
				setValueAtTime: (v: number) => {
					gain.set = v;
					if (gain.record) gain.record.lastSet = v;
				},
				linearRampToValueAtTime: () => {},
				cancelScheduledValues: (when: number) => {
					if (gain.record) gain.record.cancelled = when;
				},
				setTargetAtTime: (target: number) => {
					if (gain.record) gain.record.target = target;
				}
			};
			return { gain, connect: () => {}, disconnect: () => {} };
		}
	};
	return {
		ctx: ctx as unknown as AudioContext,
		rawCtx: ctx,
		out: {} as AudioNode,
		started,
		voices,
		decoded: ctx.decodeAudioData
	};
}

describe('createCycloneWarningAudio (#3462)', () => {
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
		const { ctx, rawCtx, out, started, voices, decoded } = fakeContext(state);
		const audio = createCycloneWarningAudio({ bus: () => ({ ctx, out }) as never });
		audio.warm();
		audio.warm();
		await vi.waitFor(() => expect(decoded).toHaveBeenCalledTimes(2));
		await new Promise((r) => setTimeout(r));
		return { audio, rawCtx, started, voices };
	}

	it('plays the grinding with its alarm as it is badly hurt', async () => {
		const { audio, started } = await ready();
		audio.step({ armour: { hurt: true, last: true } });
		expect(started).toEqual(
			CYCLONE_WARNING.hurt.map((part) => ({
				url: WARNING_URLS[part.clip].ogg,
				args: [10 + part.delayS, part.from, part.take],
				level: warningGain(part)
			}))
		);
	});

	it('loads only the two clips it is cut from: not the tram chime (#3737)', () => {
		expect(Object.keys(WARNING_URLS).sort()).toEqual(['car_scrape_1', 'veritech_damage_warning']);
	});

	it('says nothing at any other step, nor with the sound suspended', async () => {
		const { audio, started } = await ready();
		audio.step({ armour: { hurt: true } });
		audio.step({});
		const hidden = await ready('suspended');
		hidden.audio.step({ armour: { hurt: true, last: true } });
		expect([...started, ...hidden.started]).toEqual([]);
	});

	it('cuts queued and playing warning voices on restart (#3792)', async () => {
		const { audio, rawCtx, voices } = await ready();
		// Stopped while still inside the 120 ms start delay: silenced before starting.
		audio.step({ armour: { hurt: true, last: true } });
		audio.stop();
		expect(voices).toHaveLength(CYCLONE_WARNING.hurt.length);
		for (const v of voices) {
			expect(v.cancelled).toBe(10);
			expect(v.lastSet).toBe(0);
			expect(v.stopped).toBe(10);
		}
		// Stopped while playing: faded out and stopped.
		rawCtx.currentTime = 12;
		audio.step({ armour: { hurt: true, last: true } });
		rawCtx.currentTime = 12.5;
		audio.stop();
		const playing = voices.slice(CYCLONE_WARNING.hurt.length);
		expect(playing).toHaveLength(CYCLONE_WARNING.hurt.length);
		for (const v of playing) {
			expect(v.cancelled).toBe(12.5);
			expect(v.target).toBe(0);
			expect(v.stopped).toBeGreaterThan(12.5);
		}
	});
});
