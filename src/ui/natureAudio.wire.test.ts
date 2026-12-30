import { beforeEach, describe, expect, it, vi } from 'vitest';

const nature = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	hit: vi.fn(),
	stop: vi.fn()
}));
vi.mock('./natureAudio', () => ({
	createNatureAudio: () => {
		nature.made();
		return nature;
	}
}));

import type { Placement } from '../core/city/dressing';
import wireNatureAudio from './natureAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const thing = (item: Placement['item'], z: number): Placement => ({
	item,
	x: 0,
	y: 0,
	z,
	yaw: 0,
	scale: 1,
	prop: -1
});
const placements = [thing('nature/bush-a', 0), thing('nature/boulder', 30)];
const wire = (over: object = {}) =>
	wireNatureAudio({
		engine: {},
		search: '',
		onEarth: true,
		lowPower: () => false,
		...over
	} as unknown as SoundWireDeps);
const frame = (over: object = {}) =>
	({
		run: {},
		rules: {},
		inCity: true,
		ended: null,
		placements,
		...over
	}) as unknown as SoundFrameCtx;
const step = (z: number, more: object = {}) =>
	({
		step: { run: { foot: { position: { x: 0, y: 0, z } } }, ...more },
		rules: {},
		stepMs: 1000 / 60,
		ear: null
	}) as unknown as SoundStepCtx;
const shot = { shot: { lands: 'world', to: { x: 0, y: 1, z: 28.1 }, travelMs: 40 } };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
async function loaded(over?: object) {
	const w = wire(over);
	w.frame!(frame());
	await vi.waitFor(() => expect(nature.made).toHaveBeenCalledTimes(1));
	await settle();
	return w;
}
/** Jogs from 2 m short of the bush to its middle. */
const jog = (w: ReturnType<typeof wire>) => {
	for (let z = -2; z < 0; z += 0.09) w.step!(step(z));
};

beforeEach(() => vi.clearAllMocks());

describe('wireNatureAudio (#3466, #3721)', () => {
	it('fetches nothing off Earth, or before there is a town', async () => {
		expect(wire({ onEarth: false })).toEqual({});
		const w = wire();
		w.frame!(frame({ placements: [] }));
		w.frame!(frame({ inCity: false }));
		jog(w);
		await settle();
		expect(nature.made).not.toHaveBeenCalled();
	});

	it('plays a bush gone through once, and a shot on a rock', async () => {
		const w = await loaded();
		jog(w);
		expect(nature.hit.mock.calls.map(([h]) => h.kind)).toEqual(['bush']);
		w.step!(step(0, { blaster: shot }));
		expect(nature.hit.mock.calls.map(([h]) => h.kind)).toEqual(['bush', 'rock']);
	});

	it('keeps shots quiet with `?impactsfx=off`', async () => {
		const w = await loaded({ search: '?impactsfx=off' });
		w.step!(step(0, { blaster: shot }));
		expect(nature.hit).not.toHaveBeenCalled();
	});

	it('is quiet once the run is over, and starts afresh on a restart', async () => {
		const w = await loaded();
		w.frame!(frame({ ended: 0 }));
		jog(w);
		expect(nature.hit).not.toHaveBeenCalled();
		w.frame!(frame());
		jog(w);
		w.reset!();
		expect(nature.stop).toHaveBeenCalledTimes(1);
		jog(w);
		expect(nature.hit).toHaveBeenCalledTimes(2);
	});
});
