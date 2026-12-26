import { expect, it } from 'vitest';
import type { EngineAudio } from './engineAudio';
import { createRustleAudio, RUSTLE, rustleShare } from './rustleAudio';

it('rustles on one voice while the flowers turn, from their side, and is let go (#3228)', () => {
	const params: { targets: number[] }[] = [];
	const sources: { stoppedAt: number | null }[] = [];
	const param = () => {
		const p = {
			value: 0,
			targets: [] as number[],
			setValueAtTime() {},
			cancelScheduledValues() {},
			setTargetAtTime: (v: number) => p.targets.push(v)
		};
		params.push(p);
		return p;
	};
	const node = () => ({
		connect: <T>(to: T) => to,
		disconnect() {},
		frequency: param(),
		Q: param()
	});
	const source = () => {
		const s = {
			...node(),
			start() {},
			stoppedAt: null as number | null,
			stop: (t: number) => (s.stoppedAt = t)
		};
		sources.push(s);
		return s;
	};
	const panner = { ...node(), pan: param() };
	const ctx = {
		currentTime: 1,
		sampleRate: 50,
		createGain: () => ({ ...node(), gain: param() }),
		createStereoPanner: () => panner,
		createBiquadFilter: node,
		createBufferSource: source,
		createOscillator: source,
		createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) })
	};
	const engine = { bus: () => ({ ctx, out: node() }) } as unknown as Pick<EngineAudio, 'bus'>;
	const rustle = createRustleAudio(engine);
	rustle.frame(0, 0);
	expect(sources).toHaveLength(0);
	rustle.frame(0.5, -0.4);
	rustle.frame(1, -0.4);
	const made = sources.length;
	expect(made).toBeGreaterThan(0);
	const level = params.find((p) => p.targets.includes(RUSTLE.gain * 0.5))!;
	expect(level.targets).toEqual([RUSTLE.gain * 0.5, RUSTLE.gain]);
	expect((panner.pan as unknown as { targets: number[] }).targets).toContain(-0.4);
	rustle.frame(0, 0);
	expect(level.targets.at(-1)).toBe(0);
	expect(sources.every((s) => s.stoppedAt !== null)).toBe(true);
});

it('is close by or not heard at all (#3228)', () => {
	expect(rustleShare(1)).toBeGreaterThan(0.8);
	expect(rustleShare(8)).toBeLessThan(0.5);
	expect(rustleShare(25)).toBe(0);
});
