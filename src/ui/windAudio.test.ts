import { expect, it } from 'vitest';
import type { EngineAudio } from './engineAudio';
import { createWindAudio, WIND } from './windAudio';

it('rises and falls on one voice with where you are, and is let go in town (#2899)', () => {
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
	const ctx = {
		currentTime: 1,
		sampleRate: 50,
		createGain: () => ({ ...node(), gain: param() }),
		createBiquadFilter: node,
		createBufferSource: source,
		createOscillator: source,
		createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) })
	};
	const engine = { bus: () => ({ ctx, out: node() }) } as unknown as Pick<EngineAudio, 'bus'>;
	const wind = createWindAudio(engine);
	wind.frame(0);
	expect(sources).toHaveLength(0);
	wind.frame(0.5);
	wind.frame(1);
	expect(sources).toHaveLength(1 + WIND.bands.length);
	const level = params.find((p) => p.targets.length)!;
	expect(level.targets).toEqual([WIND.gain * 0.5, WIND.gain]);
	wind.frame(0);
	expect(level.targets.at(-1)).toBe(0);
	expect(sources.every((s) => s.stoppedAt !== null)).toBe(true);
});
