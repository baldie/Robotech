import { expect, it } from 'vitest';
import type { EngineAudio } from './engineAudio';
import { createRustleAudio, RUSTLE, rustleShare } from './rustleAudio';

/** A stand-in for the sound card, and all that is asked of it. */
function bench() {
	const params: { targets: number[] }[] = [];
	const sources: { from: number; stoppedAt: number | null }[] = [];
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
			from: 0,
			start: (_: number, from = 0) => (s.from = from),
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
	return { params, sources, panner, ctx, rustle: createRustleAudio(engine) };
}

it('rustles on one voice while the flowers turn, from their side, and is let go (#3228)', () => {
	const { params, sources, panner, rustle } = bench();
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

it('starts on another stretch of the leaves each time they turn (#3459)', () => {
	const { sources, rustle } = bench();
	for (let i = 0; i < 4; i++) {
		rustle.frame(1, 0);
		rustle.frame(0, 0);
	}
	const from = sources.map((s) => s.from);
	expect(from).toHaveLength(4);
	for (let i = 1; i < 4; i++) expect(Math.abs(from[i]! - from[i - 1]!)).toBeGreaterThan(0.5);
	expect(Math.max(...from)).toBeLessThan(RUSTLE.loopS);
});

it('is close by or not heard at all (#3228)', () => {
	expect(rustleShare(1)).toBeGreaterThan(0.8);
	expect(rustleShare(8)).toBeLessThan(0.5);
	expect(rustleShare(25)).toBe(0);
});

it('rustles afresh, short and on one voice, each time the player pushes in (#3371)', () => {
	const { params, sources, ctx, rustle } = bench();
	rustle.push();
	const [first] = sources;
	expect(sources).toHaveLength(1);
	expect(params.some((p) => p.targets.includes(RUSTLE.push.gain))).toBe(true);
	// It ends by itself, within the second.
	expect(first!.stoppedAt! - ctx.currentTime).toBeLessThan(1);
	const ends = first!.stoppedAt!;
	// Again before it is over: the first is cut off, not laid under it.
	ctx.currentTime += 0.2;
	rustle.push();
	expect(sources).toHaveLength(2);
	expect(first!.stoppedAt!).toBeLessThan(ends);
	expect(first!.stoppedAt! - ctx.currentTime).toBeLessThan(0.1);
	expect(sources[1]!.stoppedAt! - ctx.currentTime).toBeGreaterThan(0.3);
});
