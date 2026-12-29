import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAVE_SOUND, waveGain } from '../core/audio/waveSound';
import { NO_EVENTS } from '../core/waves/waves';
import { createWaveSoundAudio, WAVE_URLS } from './waveSoundAudio';

function fakeContext(state: AudioContextState) {
	const started: { url: string; args: number[]; rate: number }[] = [];
	const levels: number[] = [];
	const node = () => ({ connect: (to: unknown) => to, disconnect: () => {} });
	const ctx = {
		state,
		currentTime: 10,
		decodeAudioData: vi.fn(async (data: { url: string }) => data),
		createBufferSource: () => {
			const s = {
				...node(),
				buffer: null as { url: string } | null,
				playbackRate: { value: 1 },
				start: (...args: number[]) =>
					started.push({ url: s.buffer!.url, args, rate: s.playbackRate.value })
			};
			return s;
		},
		createGain: () => ({
			...node(),
			gain: {
				setValueAtTime: (v: number) => levels.push(v),
				linearRampToValueAtTime: (v: number) => levels.push(v)
			}
		}),
		createBiquadFilter: () => ({ ...node(), type: '', frequency: { value: 0 } })
	};
	return { ctx, started, levels };
}

describe('createWaveSoundAudio (#3453)', () => {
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

	async function ready(state: AudioContextState = 'running') {
		const { ctx, started, levels } = fakeContext(state);
		const audio = createWaveSoundAudio({ bus: () => ({ ctx, out: {} }) as never });
		audio.warm();
		audio.warm();
		await vi.waitFor(() => expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2));
		await new Promise((r) => setTimeout(r));
		return { audio, started, levels };
	}

	it('plays the groan as a wave sets out, then the breath once the last one has gone down', async () => {
		const { audio, started, levels } = await ready();
		audio.step({ waves: { ...NO_EVENTS, breach: 1 } });
		const groan = WAVE_SOUND.start[1];
		expect(started).toEqual([
			{ url: WAVE_URLS.blast_doors.ogg, args: [10, groan.from, groan.take], rate: groan.rate }
		]);
		// Up from nothing, held, and back to nothing: no click at either end.
		expect(levels).toEqual([0, waveGain(groan), waveGain(groan), 0]);
		audio.step({ waves: { ...NO_EVENTS, cleared: 1 } });
		const { from, take, rate, delayS } = WAVE_SOUND.over;
		expect(started[1]).toEqual({
			url: WAVE_URLS.exiting_veritech.ogg,
			args: [10 + delayS, from, take],
			rate
		});
		expect(audio.played).toBe(2);
	});

	it('plays nothing at any other step, nor with the sound suspended', async () => {
		const { audio } = await ready();
		audio.step({});
		audio.step({ waves: NO_EVENTS });
		const hidden = await ready('suspended');
		hidden.audio.step({ waves: { ...NO_EVENTS, breach: 1 } });
		expect([audio.played, hidden.audio.played]).toEqual([0, 0]);
	});
});
