// The hangar's sounds (#4362): what is heard of each thing told, and that it all ends.
import { expect, it, vi } from 'vitest';
import type { HangarTold } from '../core/earth/alphaHangar';
import { createAlphaHangarAudio } from './alphaHangarAudio';

function bench() {
	const started: { kind: string; ends: number | null }[] = [];
	const param = () => ({
		value: 0,
		setValueAtTime: vi.fn(),
		linearRampToValueAtTime: vi.fn(),
		exponentialRampToValueAtTime: vi.fn()
	});
	const node = () => ({ connect: (to: unknown) => to, disconnect: vi.fn() });
	const voice = (kind: string) => {
		const v: { kind: string; ends: number | null } = { kind, ends: null };
		return {
			...node(),
			frequency: param(),
			start: () => void started.push(v),
			stop: (t: number) => void (v.ends = t)
		};
	};
	const ctx = {
		currentTime: 1,
		sampleRate: 100,
		createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
		createGain: () => ({ ...node(), gain: param() }),
		createBiquadFilter: () => ({ ...node(), frequency: param() }),
		createStereoPanner: () => ({ ...node(), pan: param() }),
		createBufferSource: () => voice('noise'),
		createOscillator: () => voice('tone')
	};
	const audio = createAlphaHangarAudio({ bus: () => ({ ctx, out: node() }) as never });
	return { audio, started };
}
const at = { x: 0, y: 1, z: 0 };
const ear = { eye: { x: 0, y: 1, z: 5 }, target: at, up: { x: 0, y: 1, z: 0 } };

it('hears the cloth come off, the other one stir, and the engines catch, each once and ending', () => {
	const heard = (told: Partial<HangarTold>) => {
		const { audio, started } = bench();
		audio.play({ at, ...told }, ear);
		expect(started.every((v) => v.ends !== null && v.ends > 1)).toBe(true);
		return started.map((v) => v.kind);
	};
	expect(heard({ uncovered: true })).toEqual(['noise']);
	expect(heard({ stirred: true })).toEqual(['noise']);
	expect(heard({ paid: 12, stage: 3 })).toEqual(['noise', 'tone', 'tone']);
	// The scrap going in is a salvage's sound, not this.
	expect(heard({ paid: 8, stage: 1 })).toEqual([]);
});

it('is silent from across the town, and with nobody to hear it', () => {
	const { audio, started } = bench();
	audio.play({ at: { x: 0, y: 1, z: 900 }, uncovered: true }, ear);
	audio.play({ at, uncovered: true }, null);
	expect(started).toEqual([]);
});
