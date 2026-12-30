import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NATURE_CLIP_NAMES, NATURE_SOUND, natureGain, type NatureHit } from '../core/audio/nature';
import { NATURE_URLS, createNatureAudio } from './natureAudio';

const node = () => ({ connect: vi.fn((to: unknown) => to), disconnect: vi.fn() });
const param = () => ({
	value: 0,
	setValueAtTime: vi.fn(),
	linearRampToValueAtTime: vi.fn(),
	cancelScheduledValues: vi.fn()
});

function fakeContext(state: AudioContextState = 'running') {
	const sources: {
		buffer: { url: string } | null;
		start: ReturnType<typeof vi.fn>;
		stop: ReturnType<typeof vi.fn>;
		onended: (() => void) | null;
	}[] = [];
	const gains: ReturnType<typeof param>[] = [];
	const pans: number[] = [];
	const ctx = {
		state,
		currentTime: 10,
		decodeAudioData: vi.fn(async (data: { url: string }) => data),
		createBufferSource: () => {
			const s = {
				...node(),
				buffer: null,
				playbackRate: param(),
				start: vi.fn(),
				stop: vi.fn(),
				onended: null
			};
			sources.push(s);
			return s;
		},
		createGain: () => {
			const gain = param();
			gains.push(gain);
			return { ...node(), gain };
		},
		createBiquadFilter: () => ({ ...node(), type: '', frequency: param() }),
		createStereoPanner: () => {
			const pan = {
				get value() {
					return 0;
				},
				set value(v: number) {
					pans.push(v);
				}
			};
			return { ...node(), pan };
		}
	};
	return { ctx, sources, gains, pans };
}

const hit = (over: Partial<NatureHit> = {}): NatureHit => ({
	kind: 'bush',
	at: { x: 0, y: 0, z: 0 },
	force: 1,
	delayMs: 0,
	...over
});

describe('createNatureAudio (#3466)', () => {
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

	async function ready(state?: AudioContextState, lowPower = false) {
		const fake = fakeContext(state);
		const audio = createNatureAudio(
			{ bus: () => ({ ctx: fake.ctx, out: node() }) as never },
			{ lowPower, random: () => 0 }
		);
		audio.warm();
		audio.warm();
		await vi.waitFor(() =>
			expect(fake.ctx.decodeAudioData).toHaveBeenCalledTimes(NATURE_CLIP_NAMES.length)
		);
		await new Promise((r) => setTimeout(r));
		return { ...fake, audio };
	}

	it('plays the pieces of a take at its level, from its side', async () => {
		const { audio, sources, gains, pans } = await ready();
		audio.hit(hit({ kind: 'rock', delayMs: 100 }), 5, 0.4);
		const { parts } = NATURE_SOUND.rock.takes[0];
		expect(sources.map((s) => [s.buffer!.url, ...s.start.mock.calls[0]!])).toEqual(
			parts.map((p) => [NATURE_URLS[p.clip].ogg, 10 + 0.1 + p.delayS, p.from, p.take])
		);
		expect(gains[0]!.value).toBeCloseTo(natureGain('rock', 0, 1, 5), 9);
		expect(pans).toEqual([0.4]);
	});

	it('is a patter and never a wash: too close is one, and the oldest goes for a new one', async () => {
		const { audio, ctx, sources } = await ready(undefined, true);
		const per = (n: number) => sources.length / NATURE_SOUND.bush.takes[0].parts.length === n;
		audio.hit(hit(), 0, 0);
		audio.hit(hit(), 0, 0);
		expect(per(1)).toBe(true);
		for (const t of [10.2, 10.4]) {
			ctx.currentTime = t;
			audio.hit(hit(), 0, 0);
		}
		expect(per(3)).toBe(true);
		expect(sources.filter((s) => s.stop.mock.calls.length)).toHaveLength(
			NATURE_SOUND.bush.takes[0].parts.length
		);
	});

	it('says nothing with the sound suspended, and cuts all of it on a restart', async () => {
		const hidden = await ready('suspended');
		hidden.audio.hit(hit(), 0, 0);
		expect(hidden.sources).toEqual([]);
		const { audio, sources } = await ready();
		audio.hit(hit(), 0, 0);
		audio.hit(hit({ kind: 'rock' }), 0, 0);
		audio.stop();
		for (const s of sources) expect(s.stop).toHaveBeenCalledTimes(1);
	});
});
