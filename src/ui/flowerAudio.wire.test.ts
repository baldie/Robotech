import { beforeEach, describe, expect, it, vi } from 'vitest';

const flower = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	brush: vi.fn(() => true),
	pull: vi.fn(),
	stop: vi.fn()
}));
const push = vi.hoisted(() => vi.fn());
vi.mock('./flowerAudio', () => ({
	createFlowerAudio: () => {
		flower.made();
		return { ...flower, pulling: false };
	}
}));
vi.mock('./rustleAudio', () => ({
	createRustleAudio: () => ({ push, frame: vi.fn() }),
	rustleShare: () => 1
}));

import { wireRustleAudio } from './rustleAudio.wire';
import type { EngineAudio } from './engineAudio';
import type { SoundFrameCtx, SoundStepCtx } from './soundWire';

const frame = (over: object = {}) =>
	({
		run: { cells: { pull: { heldMs: 200 } } },
		inCity: true,
		paused: false,
		ended: null,
		layout: { flowers: [{}] },
		...over
	}) as unknown as SoundFrameCtx;
const step = (brushed: boolean) => ({ step: { brushed } }) as unknown as SoundStepCtx;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The wire main.ts holds, its flower recordings loaded. */
async function loaded() {
	const wire = wireRustleAudio({} as EngineAudio);
	wire.frame!(frame({ run: {} }));
	await vi.waitFor(() => expect(flower.warm).toHaveBeenCalled());
	flower.pull.mockClear();
	return wire;
}

beforeEach(() => {
	vi.clearAllMocks();
	flower.brush.mockReturnValue(true);
});

describe('the Flowers of Life recordings, wired (#3459, #3721)', () => {
	it('loads nothing where no flowers grow', async () => {
		const wire = wireRustleAudio({} as EngineAudio);
		wire.frame!(frame({ layout: null }));
		wire.frame!(frame({ layout: {} }));
		wire.step!(step(false));
		wire.reset!();
		await settle();
		expect(flower.made).not.toHaveBeenCalled();
	});

	it("plays David's brush in place of the rustle, and the rustle only before it decodes", async () => {
		const wire = await loaded();
		wire.step!(step(true));
		await settle();
		expect(flower.brush).toHaveBeenCalledTimes(1);
		expect(push).not.toHaveBeenCalled();

		flower.brush.mockReturnValue(false);
		wire.step!(step(true));
		await vi.waitFor(() => expect(push).toHaveBeenCalledTimes(1));
	});

	it('pulls only while the hold fills in live play in a town with flowers', async () => {
		const wire = await loaded();
		wire.frame!(frame());
		wire.frame!(frame({ run: { cells: { pull: { heldMs: 0 } } } }));
		wire.frame!(frame({ run: { cells: {} } }));
		wire.frame!(frame({ paused: true }));
		wire.frame!(frame({ ended: 0 }));
		wire.frame!(frame({ inCity: false }));
		wire.frame!(frame({ layout: null }));
		expect(flower.pull.mock.calls).toEqual([
			[true],
			[false],
			[false],
			[false],
			[false],
			[false],
			[false]
		]);
		expect(flower.made).toHaveBeenCalledTimes(1);
	});

	it('stops on a restart', async () => {
		const wire = await loaded();
		wire.reset!();
		expect(flower.stop).toHaveBeenCalledTimes(1);
	});
});
