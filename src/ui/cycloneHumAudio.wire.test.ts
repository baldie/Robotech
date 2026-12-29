import { beforeEach, describe, expect, it, vi } from 'vitest';

const hum = vi.hoisted(() => ({ made: vi.fn(), fail: vi.fn(), step: vi.fn(), frame: vi.fn() }));
vi.mock('./cycloneHumAudio', () => ({
	createCycloneHumAudio: () => {
		hum.made();
		return { ...hum, sounding: { engine: false, noticed: false } };
	}
}));

import wireCycloneHumAudio from './cycloneHumAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const RULES = { drive: { code: {}, tuning: { classes: { cyclone: { top: 30 } } } } };
const frame = (over: object = {}) =>
	({
		run: { tank: {}, drive: null },
		rules: RULES,
		paused: false,
		ended: null,
		...over
	}) as unknown as SoundFrameCtx;
const step = (told: object, run: object = { tank: {} }) =>
	({ step: told, run }) as unknown as SoundStepCtx;

/** The wire on Earth, its sound loaded. */
async function loaded(search = '') {
	hum.frame.mockClear();
	const wire = wireCycloneHumAudio({ engine: {}, search } as unknown as SoundWireDeps);
	await vi.waitFor(() => {
		wire.frame!(frame());
		expect(hum.frame).toHaveBeenCalled();
	});
	hum.frame.mockClear();
	return wire;
}
const heard = () => hum.frame.mock.lastCall![0] as { noticed?: number } | null;

beforeEach(() => vi.clearAllMocks());

describe('the noticed hum, wired (#3468, #3721)', () => {
	it("follows core's noticed level each step, and is quiet when the step leaves it out", async () => {
		const wire = await loaded();
		wire.step!(step({ noticed: 0.6 }));
		wire.step!(step({}));
		wire.step!(step({ noticed: 1 }, {}));
		expect(hum.step.mock.calls).toEqual([[0.6], [0]]);
		wire.frame!(frame());
		expect(heard()).not.toHaveProperty('noticed');
	});

	it('is held at nothing with `?noticedhum=off` and once the run has ended', async () => {
		const wire = await loaded();
		wire.frame!(frame({ ended: 0 }));
		expect(heard()?.noticed).toBe(0);
		wire.frame!(frame({ paused: true }));
		expect(heard()).toBeNull();
		const off = await loaded('?noticedhum=off');
		off.frame!(frame());
		expect(heard()?.noticed).toBe(0);
	});

	it('is cleared on a restart, and loads nothing outside Earth', async () => {
		const wire = await loaded();
		wire.reset!();
		expect(hum.step.mock.calls).toEqual([[0]]);
		vi.clearAllMocks();
		const city = wireCycloneHumAudio({ engine: {}, search: '' } as unknown as SoundWireDeps);
		city.frame!(frame({ run: {} }));
		city.step!(step({ noticed: 1 }));
		city.reset!();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(hum.made).not.toHaveBeenCalled();
	});
});
