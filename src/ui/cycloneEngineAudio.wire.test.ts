import { beforeEach, describe, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => ({
	warm: vi.fn(),
	fail: vi.fn(),
	rev: vi.fn(),
	frame: vi.fn(),
	stop: vi.fn()
}));
vi.mock('./cycloneEngineAudio', () => ({
	createCycloneEngineAudio: () => ({ ...engine, sounding: { engine: false, loose: false } })
}));

import wireCycloneEngineAudio from './cycloneEngineAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const BIKE = { cls: 'cyclone', x: 0, z: 0, vx: 0, vz: 1.1, boost: 1, gas: 1 };
const RULES = {
	drive: {
		code: { engineOn: () => true, runsLoose: (c: { loose?: string }) => c.loose === 'running' },
		tuning: { classes: { cyclone: { top: 30 } } }
	}
};
const frame = (over: object = {}) =>
	({
		run: { tank: {}, drive: BIKE },
		rules: RULES,
		inCity: true,
		paused: false,
		ended: null,
		seenEar: null,
		...over
	}) as unknown as SoundFrameCtx;
const step = (drive: object, clock = 0) =>
	({
		step: { drive, run: { drive: BIKE, clock } },
		run: { tank: {} }
	}) as unknown as SoundStepCtx;

async function loaded() {
	const wire = wireCycloneEngineAudio({ engine: {}, search: '' } as unknown as SoundWireDeps);
	await vi.waitFor(() => {
		wire.frame!(frame());
		expect(engine.frame).toHaveBeenCalled();
	});
	engine.frame.mockClear();
	return wire;
}

beforeEach(() => vi.clearAllMocks());

describe("the Cyclone's engine, wired (#4284)", () => {
	it('fails to start under whoever gets on it empty (#4095), and only then', async () => {
		const wire = await loaded();
		wire.step!(step({ in: { runs: true, bike: true } }));
		wire.step!(step({ clicked: true, bike: true }));
		expect(engine.fail).not.toHaveBeenCalled();
		wire.step!(step({ in: { runs: true, bike: true, dry: true } }));
		expect(engine.fail).toHaveBeenCalledOnce();
	});

	it("revs on core's word, not again for a while on the sim clock, and afresh in a new run", async () => {
		const wire = await loaded();
		const away = { step: { slide: 0, rev: true } };
		for (const clock of [1000, 2000, 4900]) wire.step!(step(away, clock));
		expect(engine.rev).toHaveBeenCalledTimes(1);
		wire.step!(step(away, 5000));
		expect(engine.rev).toHaveBeenCalledTimes(2);
		wire.reset!();
		wire.step!(step(away, 10));
		expect(engine.rev).toHaveBeenCalledTimes(3);
	});

	it('hands over the bike ridden and any rolling on alone, holds when paused and stops at the end', async () => {
		const wire = await loaded();
		const cars = [
			{ x: 5, y: 0, z: 6, vx: 0, vz: 15, loose: 'running' },
			{ x: 9, y: 0, z: 9 }
		];
		wire.frame!(frame({ run: { tank: {}, drive: null, cars } }));
		const told = engine.frame.mock.lastCall![0] as {
			engine: object;
			loose: { at: object; engine: object }[];
		};
		expect(told.engine).toMatchObject({ engine: 'off' });
		expect(told.loose).toHaveLength(1);
		expect(told.loose[0]).toMatchObject({ at: cars[0], engine: { engine: 'on', speed: 0.5 } });
		wire.frame!(frame({ paused: true }));
		expect(engine.frame.mock.lastCall![0]).toBeNull();
		engine.frame.mockClear();
		wire.frame!(frame({ ended: 0 }));
		expect(engine.stop).toHaveBeenCalledOnce();
		expect(engine.frame).not.toHaveBeenCalled();
	});
});
