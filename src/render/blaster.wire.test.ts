// What the hand blaster's shots look like (#3245): each leaves the gun as drawn.
import type { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { BLASTER } from '../core/onfoot/blaster';
import type { RunStep } from '../core/run';
import { wireBlaster } from './blaster.wire';

const fire = vi.fn();
vi.mock('./gun', () => ({
	GUN_LOOK: {},
	createGunView: () => ({ fire, frame: () => undefined, reset: () => undefined })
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
});
