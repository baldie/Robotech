import { beforeEach, describe, expect, it, vi } from 'vitest';

const down = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	play: vi.fn(() => true),
	stop: vi.fn()
}));
vi.mock('./pilotDownAudio', () => ({
	createPilotDownAudio: () => {
		down.made();
		return { warm: down.warm, play: down.play, stop: down.stop };
	}
}));

import { wirePilotDownAudio } from './pilotDownAudio.wire';
import type { SoundFrameCtx, SoundWireDeps } from './soundWire';

const wire = (onEarth = true) =>
	wirePilotDownAudio({ engine: {}, search: '', onEarth } as unknown as SoundWireDeps);
const frame = {} as SoundFrameCtx;

beforeEach(() => {
	vi.clearAllMocks();
	down.play.mockReturnValue(true);
});

describe('wirePilotDownAudio (#3461, #3721)', () => {
	it('loads nothing off Earth and leaves the kill to the explosion', async () => {
		const w = wire(false);
		w.frame!(frame);
		expect(w.killed({ pilotDown: { blast: false } })).toBe(false);
		w.reset!();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(down.made).not.toHaveBeenCalled();
	});

	it('loads once on Earth, plays only for a death on foot, and stops on a restart', async () => {
		const w = wire();
		w.frame!(frame);
		// Not loaded yet: the caller plays the explosion.
		expect(w.killed({ pilotDown: { blast: false } })).toBe(false);
		await vi.waitFor(() => expect(down.warm).toHaveBeenCalledTimes(1));
		w.frame!(frame);
		expect(down.warm).toHaveBeenCalledTimes(2);
		expect(down.made).toHaveBeenCalledTimes(1);

		expect(w.killed({})).toBe(false);
		expect(down.play).not.toHaveBeenCalled();
		expect(w.killed({ pilotDown: { blast: false } })).toBe(true);
		expect(w.killed({ pilotDown: { blast: true } })).toBe(true);
		expect(down.play.mock.calls).toEqual([[false], [true]]);
		down.play.mockReturnValue(false);
		expect(w.killed({ pilotDown: { blast: false } })).toBe(false);

		w.reset!();
		expect(down.stop).toHaveBeenCalledTimes(1);
	});
});
