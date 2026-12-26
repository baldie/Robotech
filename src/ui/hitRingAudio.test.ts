import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HIT_RING, type HitRing } from '../core/audio/hitRing';
import { createHitRingAudio } from './hitRingAudio';

const CLANK: HitRing = { on: 'hull', near: 0.5, pan: -0.4, take: 1 };
const TICK: HitRing = { on: 'shield', near: 0.5, pan: 0.4, take: 0 };

function fakeEngine() {
	const param = () => ({
		value: 0,
		setValueAtTime() {},
		linearRampToValueAtTime() {},
		exponentialRampToValueAtTime() {}
	});
	const make = (kind: string) => ({
		kind,
		gain: param(),
		pan: param(),
		frequency: param(),
		playbackRate: param(),
		buffer: null as unknown,
		joined: false,
		onended: null as (() => void) | null,
		stopAt: 0,
		connect<T>(to: T) {
			this.joined = true;
			return to;
		},
		disconnect() {
			this.joined = false;
		},
		start() {},
		stop(at: number) {
			this.stopAt = at;
		}
	});
	const all: ReturnType<typeof make>[] = [];
	const kept = (kind: string) => {
		const node = make(kind);
		all.push(node);
		return node;
	};
	const ctx = {
		currentTime: 0,
		state: 'running',
		createGain: () => kept('gain'),
		createStereoPanner: () => kept('panner'),
		createOscillator: () => kept('tone'),
		createBufferSource: () => kept('clip'),
		decodeAudioData: () => Promise.resolve({ duration: 2 })
	};
	return { all, bus: () => ({ ctx, out: make('out') }) as never };
}

describe('hits rung (#3128)', () => {
	beforeEach(() =>
		vi.stubGlobal('fetch', () =>
			Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) })
		)
	);
	afterEach(() => vi.unstubAllGlobals());
	const ready = () => new Promise((done) => setTimeout(done, 0));

	it('a shield is tones, bare metal the clip cut short, each on its side', async () => {
		const engine = fakeEngine();
		const audio = createHitRingAudio(engine, () => true);
		await ready();
		expect([audio.ring(TICK), audio.ring(CLANK)]).toEqual([true, true]);
		expect(engine.all.filter((n) => n.kind === 'tone')).toHaveLength(HIT_RING.tick.hz.length);
		const [clip] = engine.all.filter((n) => n.kind === 'clip');
		expect(clip!.buffer).not.toBeNull();
		expect(clip!.stopAt).toBeLessThan(0.3);
		expect(engine.all.filter((n) => n.kind === 'panner').map((n) => n.pan.value)).toEqual([
			0.4, -0.4
		]);
	});

	it('sounds two at once at most, and leaves nothing joined when they end', async () => {
		const engine = fakeEngine();
		const audio = createHitRingAudio(engine, () => true);
		await ready();
		expect([1, 2, 3].map(() => audio.ring(TICK))).toEqual([true, true, false]);
		for (const n of engine.all) n.onended?.();
		expect(engine.all.some((n) => n.joined)).toBe(false);
		expect(audio.ring(CLANK)).toBe(true);
	});

	it('is silent with no sound to play on', () => {
		expect(createHitRingAudio({ bus: () => null }, () => true).ring(TICK)).toBe(false);
	});
});
