import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	step: vi.fn(),
	frame: vi.fn(),
	stop: vi.fn(),
	duck: 0.6,
	heard: { plays: 0, clip: null }
}));
vi.mock('./regisAudio', () => ({
	createRegisAudio: (...args: unknown[]) => {
		audio.made(...args);
		return audio;
	}
}));

import { wireRegisAudio } from './regisAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

let bus: object | null;
const engine = { bus: () => bus } as unknown as SoundWireDeps['engine'];
const deps: SoundWireDeps = { engine, search: '', onEarth: true, lowPower: () => false };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const ear = {} as SoundStepCtx['ear'];
const frame = (run: object, more: object = {}) =>
	({ run, rules: {}, ended: null, paused: false, ear, ...more }) as unknown as SoundFrameCtx;
const on = { regis: {}, clock: 20, scouts: [{ id: 4, position: { x: 1, y: 0, z: 2 } }] };

describe('the Regis’s voice, wired (#3917)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		bus = {};
	});

	it('loads nothing without her in the run, before it is under way, or before a press', async () => {
		const wire = wireRegisAudio(deps);
		wire.frame?.(frame({ clock: 20, scouts: [] }));
		wire.frame?.(frame({ ...on, clock: 0 }));
		bus = null;
		wire.frame?.(frame(on));
		wire.step?.({ step: { regis: [] }, ear } as unknown as SoundStepCtx);
		wire.reset?.();
		await settle();
		expect(audio.made).not.toHaveBeenCalled();
		expect(wire.duck()).toBe(1);
	});

	it('has the one line of the opening in every run (#4330), fetched alone, and none of her after it', async () => {
		const wire = wireRegisAudio(deps);
		const land = { opening: { phase: 'land' }, clock: 20, scouts: on.scouts };
		wire.frame?.(frame(land));
		await settle();
		wire.frame?.(frame(land));
		expect(audio.warm.mock.calls).toEqual([[true]]);
		const regis = [{ kind: 'starts' }];
		wire.step?.({ step: { regis }, ear } as unknown as SoundStepCtx);
		expect(audio.step).toHaveBeenCalledExactlyOnceWith(regis, ear);
		// Watched or skipped, it is said to its end in the yard; but not on into the town.
		wire.frame?.(frame({ ...land, opening: { phase: 'yard' } }));
		expect(audio.stop).not.toHaveBeenCalled();
		wire.frame?.(frame({ clock: 40, scouts: on.scouts }));
		expect(audio.stop).toHaveBeenCalled();
		// With her in the run, all of them.
		wire.frame?.(frame({ ...land, regis: {} }));
		expect(audio.warm).toHaveBeenLastCalledWith(false);
	});

	it('has the opening’s line in before its card lifts (#4500), with no press yet and nothing under way', async () => {
		bus = null;
		const wire = wireRegisAudio(deps);
		let landed!: () => void;
		audio.warm.mockReturnValueOnce(new Promise<void>((resolve) => (landed = resolve)));
		let ready = false;
		void wire.ready({ opening: { phase: 'land' }, clock: 0 } as never).then(() => (ready = true));
		await settle();
		expect(audio.warm.mock.calls).toEqual([[true]]);
		expect(ready).toBe(false);
		landed();
		await settle();
		expect(ready).toBe(true);
	});

	it('asks for nothing ahead of a run with no opening', async () => {
		await wireRegisAudio(deps).ready({ clock: 0 } as never);
		expect(audio.made).not.toHaveBeenCalled();
	});

	it('hands on her words, where her Invid is, and a pause; and stops with the run', async () => {
		const wire = wireRegisAudio(deps);
		wire.frame?.(frame(on));
		await settle();
		wire.frame?.(frame(on, { paused: true }));
		expect(audio.warm).toHaveBeenCalled();
		const [at, heardBy, paused] = audio.frame.mock.calls.at(-1)!;
		expect([at(4), at(5), heardBy, paused]).toEqual([on.scouts[0]!.position, undefined, ear, true]);
		expect(wire.duck()).toBe(0.6);
		const regis = [{ kind: 'over' }];
		wire.step?.({ step: { regis }, ear } as unknown as SoundStepCtx);
		expect(audio.step).toHaveBeenCalledExactlyOnceWith(regis, ear);
		expect(audio.stop).not.toHaveBeenCalled();
		wire.frame?.(frame(on, { ended: 5 }));
		wire.reset?.();
		expect(audio.stop).toHaveBeenCalledTimes(2);
	});

	it('hears her from the eye that draws (#4164): by her, for the first line', async () => {
		const wire = wireRegisAudio(deps);
		wire.frame?.(frame(on));
		await settle();
		const seenEar = { eye: { x: 9, y: 2, z: 9 } };
		wire.frame?.(frame(on, { seenEar }));
		expect(audio.frame.mock.calls.at(-1)![1]).toBe(seenEar);
	});
});
