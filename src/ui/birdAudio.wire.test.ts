import { beforeEach, describe, expect, it, vi } from 'vitest';

const birds = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	step: vi.fn(),
	stop: vi.fn()
}));
vi.mock('./birdAudio', () => ({
	createBirdAudio: (...args: unknown[]) => {
		birds.made(...args);
		return birds;
	}
}));

import wireBirdAudio from './birdAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const engine = {} as SoundWireDeps['engine'];
const deps: SoundWireDeps = { engine, search: '', onEarth: true, lowPower: () => true };
const ear = {} as SoundStepCtx['ear'];
const frame = (run: object) => ({ run }) as unknown as SoundFrameCtx;
const step = (what: object) => ({ step: what, ear }) as unknown as SoundStepCtx;
const startled = { startled: [{ x: 1, y: 8, z: 2 }] };

describe('the rooftop birds, wired (#3467, #3721)', () => {
	beforeEach(() => vi.clearAllMocks());

	it('loads nothing where the run has no birds', async () => {
		const wire = wireBirdAudio(deps);
		wire.frame?.(frame({}));
		wire.step?.(step({}));
		wire.step?.(step({ birds: { startled: [] } }));
		wire.reset?.();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(birds.made).not.toHaveBeenCalled();
	});

	it('warms on Earth, plays a startled flock from the ear, and stops on reset', async () => {
		const wire = wireBirdAudio(deps);
		wire.frame?.(frame({ birds: {} }));
		await vi.waitFor(() => expect(birds.warm).toHaveBeenCalled());
		expect(birds.made).toHaveBeenCalledExactlyOnceWith(engine, { lowPower: true });

		wire.step?.(step({ birds: startled }));
		expect(birds.step).toHaveBeenCalledExactlyOnceWith(startled, ear);

		wire.reset?.();
		expect(birds.stop).toHaveBeenCalledOnce();
	});
});
