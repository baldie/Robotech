import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ear } from '../core/audio/intruder';
import wireEarthDoorAudio from './earthDoorAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const audio = {
	warm: vi.fn(),
	garage: vi.fn(),
	tailgate: vi.fn(),
	frame: vi.fn(),
	stop: vi.fn()
};
vi.mock('./earthDoorAudio', () => ({ createEarthDoorAudio: () => audio }));

const ear = (x: number): Ear => ({
	eye: { x, y: 2, z: 0 },
	target: { x, y: 2, z: 10 },
	up: { x: 0, y: 1, z: 0 }
});
const door = { garage: 1, at: { x: 50, y: 2, z: 0 } };
const gate = { truck: 0, kind: 'down', at: { x: 3, y: 1, z: 0 } } as const;
const step = (told: object, at = ear(0)) => ({ step: told, ear: at }) as unknown as SoundStepCtx;
const frame = (rules: object, tank: unknown = {}, at = ear(0), over: object = {}) =>
	({ run: { tank }, rules, ear: at, ended: null, ...over }) as unknown as SoundFrameCtx;
const loaded = () => vi.dynamicImportSettled();

describe('wireEarthDoorAudio (#3460, #3721)', () => {
	beforeEach(() => vi.clearAllMocks());
	const wire = () => wireEarthDoorAudio({ engine: {} } as SoundWireDeps);

	it('loads on Earth alone, ahead of the first door, and follows the ear every frame', async () => {
		const w = wire();
		w.frame!(frame({ drive: {} }));
		w.frame!(frame({ drive: {}, garages: {} }, null));
		await loaded();
		w.frame!(frame({ drive: {} }));
		expect(audio.frame).not.toHaveBeenCalled();

		w.frame!(frame({ drive: {}, garages: {} }));
		await loaded();
		expect(audio.warm).toHaveBeenCalled();
		w.frame!(frame({ drive: {}, garages: {} }, {}, ear(9)));
		expect(audio.frame).toHaveBeenLastCalledWith(ear(9));

		w.step!(step({ garageDoors: [door], tailgates: [gate] }, ear(4)));
		expect(audio.garage.mock.calls).toEqual([[door.at, ear(4)]]);
		expect(audio.tailgate.mock.calls).toEqual([[gate, ear(4)]]);
	});

	it('holds doors heard before it loads, and plays each once from the latest ear', async () => {
		const w = wire();
		w.step!(step({ garageDoors: [door], tailgates: [gate] }));
		w.frame!(frame({}, null, ear(7)));
		expect(audio.garage).not.toHaveBeenCalled();
		await loaded();
		expect(audio.garage.mock.calls).toEqual([[door.at, ear(7)]]);
		expect(audio.tailgate.mock.calls).toEqual([[gate, ear(7)]]);
	});

	it('drops held doors and stops ringing ones on a new run', async () => {
		const w = wire();
		w.step!(step({ garageDoors: [door] }));
		w.reset!();
		await loaded();
		expect(audio.garage).not.toHaveBeenCalled();
		w.reset!();
		expect(audio.stop).toHaveBeenCalledTimes(1);
	});

	it.each([
		['the run or the credits', { ended: 0 }],
		['End run in endless', { run: { tank: {}, waves: { over: 'quit' } } }]
	])('falls silent on %s, dropping held doors, and plays again after (#3791)', async (_, over) => {
		const earth = { drive: {}, garages: {} };
		const w = wire();
		w.step!(step({ garageDoors: [door], tailgates: [gate] }));
		w.frame!(frame(earth, {}, ear(0), over));
		await loaded();
		expect(audio.garage).not.toHaveBeenCalled();
		expect(audio.tailgate).not.toHaveBeenCalled();

		w.frame!(frame(earth, {}, ear(0), over));
		expect(audio.stop).toHaveBeenCalledTimes(1);
		expect(audio.frame).not.toHaveBeenCalled();

		w.frame!(frame(earth));
		w.step!(step({ garageDoors: [door] }));
		expect(audio.stop).toHaveBeenCalledTimes(1);
		expect(audio.frame).toHaveBeenCalledTimes(1);
		expect(audio.garage).toHaveBeenCalledTimes(1);
	});
});
