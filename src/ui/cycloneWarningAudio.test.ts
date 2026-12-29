import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CYCLONE_WARNING, warningGain } from '../core/audio/cycloneWarning';
import { WARNING_URLS, createCycloneWarningAudio } from './cycloneWarningAudio';

function fakeContext(state: AudioContextState = 'running') {
	const started: { url: string; args: number[]; level: number }[] = [];
	const ctx = {
		state,
		currentTime: 10,
		decodeAudioData: vi.fn(async (data: { url: string }) => data),
		createBufferSource: () => {
			let to = { gain: { set: 0 } };
			const s = {
				buffer: null as { url: string } | null,
				connect: (node: typeof to) => (to = node),
				disconnect: () => {},
				start: (...args: number[]) => started.push({ url: s.buffer!.url, args, level: to.gain.set })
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
		}
	};
	return {
		ctx: ctx as unknown as AudioContext,
		out: {} as AudioNode,
		started,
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
		const { ctx, out, started, decoded } = fakeContext(state);
		const audio = createCycloneWarningAudio({ bus: () => ({ ctx, out }) as never });
		audio.warm();
		audio.warm();
		await vi.waitFor(() => expect(decoded).toHaveBeenCalledTimes(2));
		await new Promise((r) => setTimeout(r));
		return { audio, started };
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
});
