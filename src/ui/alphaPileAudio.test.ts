// The pile's sounds (#4368): what is heard of each thing told, and that it all ends.
import { expect, it, vi } from 'vitest';
import type { HangarTold } from '../core/earth/alphaHangar';
import { createAlphaPileAudio } from './alphaPileAudio';

const at = { x: 0, y: 1, z: 0 };
const ear = { eye: { x: 0, y: 1, z: 5 }, target: at, up: { x: 0, y: 1, z: 0 } };
function bench() {
	const ends: number[] = [];
	const param = () => ({
		value: 0,
		setValueAtTime: vi.fn(),
		linearRampToValueAtTime: vi.fn(),
		exponentialRampToValueAtTime: vi.fn()
	});
	const node = () => ({ connect: (to: unknown) => to, disconnect: vi.fn() });
	const ctx = {
		currentTime: 1,
		createGain: () => ({ ...node(), gain: param() }),
		createOscillator: () => ({
			...node(),
			frequency: param(),
			start: vi.fn(),
			stop: (t: number) => void ends.push(t)
		})
	};
	return { ends, audio: createAlphaPileAudio({ bus: () => ({ ctx, out: node() }) as never }) };
}

it('hears each canister set down, one taken, and a part bolted on, all ending', () => {
	const heard = (told: Partial<HangarTold>, from: typeof ear | null = ear) => {
		const { audio, ends } = bench();
		audio.play({ at, ...told }, from);
		expect(ends.every((t) => t > 1 && t < 3)).toBe(true);
		return ends.length;
	};
	expect([heard({ stored: 3 }), heard({ stored: 7 }), heard({ took: true })]).toEqual([1, 3, 1]);
	expect(heard({ fitted: { part: 'guns', level: 1 } })).toBe(3);
	expect([heard({ uncovered: true }), heard({ stored: 3 }, null)]).toEqual([0, 0]);
});

it('puts a thump under the rounds of better guns alone', () => {
	const { audio, ends } = bench();
	audio.fire(1, 0);
	expect(ends).toHaveLength(0);
	audio.fire(1, 2);
	expect(ends).toHaveLength(1);
});
