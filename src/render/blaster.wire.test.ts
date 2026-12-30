// What the hand blaster's shots look like (#3245): each leaves the gun as drawn.
import type { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { BLASTER } from '../core/onfoot/blaster';
import type { RunStep } from '../core/run';
import { wireBlaster } from './blaster.wire';

const fire = vi.fn();
const tint = vi.fn();
vi.mock('./gun', () => ({
	GUN_LOOK: {},
	DAMAGE_TRACERS: [
		{ rim: [1, 0.71, 0.24], core: [1, 0.98, 0.84] },
		{ rim: [1, 0.9, 0.12], core: [1, 1, 0.82] },
		{ rim: [0.3, 1, 0.28], core: [0.9, 1, 0.86] },
		{ rim: [0.25, 0.62, 1], core: [0.88, 0.95, 1] }
	],
	createGunView: () => ({ fire, tint, frame: () => undefined, reset: () => undefined })
}));
vi.mock('../ui/hud/blasterSight', () => ({
	createBlasterSight: () => ({ update: () => undefined })
}));

const shot = {
	from: { x: 0, y: 1, z: 0 },
	to: { x: 0, y: 1, z: 9 },
	travelMs: 50,
	lands: 'world'
} as const;
const step = { shot, ping: { at: shot.from, reach: 30 } } as RunStep['blaster'];

describe('the hand blaster’s shots', () => {
	it('leave the muzzle of the frame that draws them, once, or core’s own place with no gun drawn', () => {
		vi.stubGlobal('document', { body: { dataset: {} }, querySelector: () => null });
		const sound = { blaster: vi.fn(), overheat: vi.fn(), dry: vi.fn() };
		const wire = wireBlaster({ scene: {} as Scene, gunFx: {} as never, sound });
		const eye = { x: 0, y: 2, z: -3 };
		const frame = (muzzle: typeof eye | null) =>
			wire.frame({}, BLASTER, true, 16, eye, 0.001, muzzle);
		wire.step(step);
		expect(sound.blaster).toHaveBeenCalledOnce();
		expect(fire).not.toHaveBeenCalled();
		const muzzle = { x: 0.3, y: 1.3, z: 0.7 };
		frame(muzzle);
		frame(muzzle);
		expect(fire.mock.calls).toEqual([[[shot], muzzle]]);
		wire.step(step);
		frame(null);
		expect(fire.mock.lastCall).toEqual([[shot], shot.from]);
		wire.step(step);
		wire.reset();
		frame(muzzle);
		expect(fire).toHaveBeenCalledTimes(2);
		wire.step({ cue: 'overheat' });
		wire.step({ cue: 'dry' });
		expect(sound.overheat).toHaveBeenCalledOnce();
		expect(sound.dry).toHaveBeenCalledOnce();
		vi.unstubAllGlobals();
	});

	it('passes weapon and upgrade level to sound.blaster, defaulting to blaster/saddle at level 0 (#3469)', () => {
		const sound = { blaster: vi.fn(), overheat: vi.fn(), dry: vi.fn() };
		const wire = wireBlaster({ scene: {} as Scene, gunFx: {} as never, sound });
		wire.step({ shot });
		wire.step({ shot, saddle: true });
		wire.step({ shot }, { weapon: 'blaster', level: 2 });
		wire.step({ shot }, { weapon: 'armour', level: 3 });
		expect(sound.blaster.mock.calls).toEqual([
			[{ weapon: 'blaster', level: 0 }],
			[{ weapon: 'saddle', level: 0 }],
			[{ weapon: 'blaster', level: 2 }],
			[{ weapon: 'armour', level: 3 }]
		]);
	});

	it('tints the shots by weapon upgrade level so each level has its own colour (#3439)', () => {
		vi.stubGlobal('document', { body: { dataset: {} }, querySelector: () => null });
		tint.mockClear();
		const sound = { blaster: vi.fn(), overheat: vi.fn(), dry: vi.fn() };
		const wire = wireBlaster({ scene: {} as Scene, gunFx: {} as never, sound });
		const eye = { x: 0, y: 2, z: -3 };
		type Pos = typeof eye;
		const call = wire.frame as (
			run: Record<string, unknown>,
			tuning: typeof BLASTER,
			sighted: boolean,
			dtMs: number,
			eye: Pos,
			pixel: number,
			muzzle: Pos | null,
			level?: number
		) => void;
		call({}, BLASTER, true, 16, eye, 0.001, null, 0);
		call({}, BLASTER, true, 16, eye, 0.001, null, 1);
		call({}, BLASTER, true, 16, eye, 0.001, null, 2);
		call({}, BLASTER, true, 16, eye, 0.001, null, 3);
		expect(tint).toHaveBeenCalledTimes(4);
		expect(tint.mock.calls.map(([rim]) => JSON.stringify(rim))).toEqual([
			JSON.stringify([1, 0.71, 0.24]),
			JSON.stringify([1, 0.9, 0.12]),
			JSON.stringify([0.3, 1, 0.28]),
			JSON.stringify([0.25, 0.62, 1])
		]);
		vi.unstubAllGlobals();
	});
});
