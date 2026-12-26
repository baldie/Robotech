import { describe, expect, it } from 'vitest';
import { NEAR_MISS, type CrackVoice } from '../core/audio/nearMiss';
import { createNearMissAudio } from './nearMissAudio';

const VOICE: CrackVoice = { gain: 0.4, snap: 0.5, pans: [-0.8, 0, 0.8] };

function fakeEngine() {
	const param = () => ({
		value: 0,
		setValueAtTime() {},
		linearRampToValueAtTime() {},
		exponentialRampToValueAtTime() {},
		curve: null as number[] | null,
		setValueCurveAtTime(curve: Float32Array) {
			this.curve = [...curve];
		}
	});
	const make = () => ({
		gain: param(),
		pan: param(),
		frequency: param(),
		Q: param(),
		joined: false,
		onended: null as (() => void) | null,
		connect<T>(to: T) {
			this.joined = true;
			return to;
		},
		disconnect() {
			this.joined = false;
		},
		start() {},
		stop() {}
	});
	const all: ReturnType<typeof make>[] = [];
	const sources: typeof all = [];
	const panners: typeof all = [];
	const kept = (...lists: (typeof all)[]) => {
		const node = make();
		for (const list of [all, ...lists]) list.push(node);
		return node;
	};
	const ctx = {
		currentTime: 0,
		sampleRate: 1000,
		createBuffer: (_: number, length: number) => ({
			getChannelData: () => new Float32Array(length)
		}),
		createGain: () => kept(),
		createBiquadFilter: () => kept(),
		createStereoPanner: () => kept(panners),
		createBufferSource: () => kept(sources)
	};
	return { all, sources, panners, bus: () => ({ ctx, out: make() }) as never };
}

describe('the near-miss crack played (#3130)', () => {
	it('sweeps across the ears it is told to', () => {
		const engine = fakeEngine();
		expect(createNearMissAudio(engine).crack(VOICE)).toBe(true);
		const [from, middle, to] = engine.panners[0]!.pan.curve!;
		expect([from! < 0, middle, to! > 0]).toEqual([true, 0, true]);
	});

	it('sounds two at once at most, and leaves nothing joined when they end', () => {
		const engine = fakeEngine();
		const audio = createNearMissAudio(engine);
		const played = Array.from({ length: NEAR_MISS.voices + 1 }, () => audio.crack(VOICE));
		expect(played).toEqual([true, true, false]);
		for (const s of engine.sources) s.onended!();
		expect(engine.all.some((n) => n.joined)).toBe(false);
		expect(audio.crack(VOICE)).toBe(true);
	});

	it('is silent with no sound to play on', () => {
		expect(createNearMissAudio({ bus: () => null }).crack(VOICE)).toBe(false);
	});
});
