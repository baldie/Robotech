import { expect, it } from 'vitest';
import { FLOWER_POD } from '../core/audio/flowerPod';
import type { EngineAudio } from './engineAudio';
import { createFlowerPodAudio } from './flowerPodAudio';

function bench(state = 'running') {
	const sources: {
		buffer: { length: number } | null;
		startedAt: number | null;
		stoppedAt: number | null;
		onended: (() => void) | null;
	}[] = [];
	const heardFrom: unknown[] = [];
	const ctx = {
		state,
		currentTime: 2,
		createBuffer: (_: number, length: number) => ({
			length,
			getChannelData: () => new Float32Array(length)
		}),
		createGain: () => ({
			connect: (to: unknown) => heardFrom.push(to),
			disconnect() {},
			gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }
		}),
		createBufferSource() {
			const s = {
				buffer: null,
				startedAt: null as number | null,
				stoppedAt: null as number | null,
				onended: null,
				connect() {},
				disconnect() {},
				start: (t: number) => (s.startedAt = t),
				stop: (t: number) => (s.stoppedAt = t)
			};
			sources.push(s);
			return s;
		}
	};
	const outside = {};
	const engine = { bus: () => ({ ctx, out: {}, outside }) } as unknown as Pick<EngineAudio, 'bus'>;
	const audio = createFlowerPodAudio(engine, { random: () => 0 });
	return { audio, ctx, sources, heardFrom, outside };
}

it('snaps at once, then puts the pod in the hand, with a new snap the next time (#3459)', () => {
	const { audio, sources, heardFrom, outside } = bench();
	audio.warm();
	expect(sources).toHaveLength(0);
	audio.tear();
	expect(sources.map((s) => s.startedAt)).toEqual([2, 2 + FLOWER_POD.pickup.afterS]);
	expect(heardFrom).toEqual([outside, outside]);
	audio.tear();
	expect(sources).toHaveLength(4);
	expect(sources[2]!.buffer).not.toBe(sources[0]!.buffer);
	expect(sources[3]!.buffer).toBe(sources[1]!.buffer);
});

it('lets go of both on a restart, the one still to come too, and of none already over', () => {
	const { audio, ctx, sources } = bench();
	audio.tear();
	sources[0]!.onended!();
	ctx.currentTime = 2.1;
	audio.stop();
	expect(sources[0]!.stoppedAt).toBeNull();
	expect(sources[1]!.stoppedAt).toBeLessThan(2 + FLOWER_POD.pickup.afterS);
});

it('saves nothing up while the sound is held', () => {
	const { audio, sources } = bench('suspended');
	audio.tear();
	expect(sources).toHaveLength(0);
});
