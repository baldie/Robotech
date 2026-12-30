import type { Scene } from '@babylonjs/core/scene';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BLASTER, type BlasterShot } from '../core/onfoot/blaster';
import { armourSeen, type ArmourWireDeps } from '../render/armour.wire';
import { wireBlaster } from '../render/blaster.wire';
import type { SoundFrameCtx, SoundWireDeps } from './soundWire';

const audio = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	fire: vi.fn(() => true),
	stop: vi.fn()
}));
vi.mock('./riderLaserAudio', () => ({
	createRiderLaserAudio: () => {
		audio.made();
		return audio;
	}
}));
vi.mock('../render/gun', () => ({
	GUN_LOOK: {},
	createGunView: () => ({ fire: () => undefined, frame: () => undefined, reset: () => undefined })
}));
vi.mock('./hud/blasterSight', () => ({
	createBlasterSight: () => ({ update: () => undefined })
}));

import { wireRiderLaserAudio } from './riderLaserAudio.wire';

const wire = (over: Partial<SoundWireDeps> = {}) =>
	wireRiderLaserAudio({
		engine: {},
		search: '',
		onEarth: true,
		lowPower: () => false,
		...over
	} as unknown as SoundWireDeps);

const framed = (blaster: unknown = BLASTER) => ({ rules: { blaster } }) as unknown as SoundFrameCtx;

const shot: BlasterShot = {
	from: { x: 0, y: 1, z: 0 },
	to: { x: 0, y: 1, z: 9 },
	travelMs: 50,
	lands: 'world'
};

beforeEach(() => {
	vi.clearAllMocks();
	audio.fire.mockReturnValue(true);
});

describe('wireRiderLaserAudio (#3708)', () => {
	it('warms on Earth and plays David’s shot for hand blaster on foot, saddle gun and Cyclone armour gun', async () => {
		const w = wire({ onEarth: true });
		w.frame!(framed(BLASTER));
		await vi.waitFor(() => expect(audio.warm).toHaveBeenCalled());

		const fallback = vi.fn();
		const blasterView = wireBlaster({
			scene: {} as Scene,
			gunFx: {} as never,
			sound: {
				blaster: () => {
					if (!w.fire()) fallback();
				},
				overheat: vi.fn(),
				dry: vi.fn()
			}
		});
		const armourWire: Pick<ArmourWireDeps, 'gun'> = {
			gun: (b) => blasterView.step(b)
		};

		// 1. Hand blaster on foot
		blasterView.step({ shot, ping: { at: shot.from, reach: 30 } });
		// 2. Saddle gun on the Cyclone
		blasterView.step({ shot, saddle: true });
		// 3. Gun in Cyclone armour
		armourSeen({ shot }, armourWire as ArmourWireDeps);

		expect(audio.fire).toHaveBeenCalledTimes(3);
		expect(fallback).not.toHaveBeenCalled();

		// Falls back to stand-in chirp only if David's file has not decoded yet.
		audio.fire.mockReturnValueOnce(false);
		blasterView.step({ shot });
		expect(fallback).toHaveBeenCalledTimes(1);

		w.reset!();
		w.stop();
		expect(audio.stop).toHaveBeenCalledTimes(2);
	});

	it('loads nothing and never fires off Earth (Macross City and space stay as before)', () => {
		const w = wire({ onEarth: false });
		w.frame?.(framed(BLASTER));
		expect(w.fire()).toBe(false);
		w.stop();
		w.reset?.();
		expect(audio.made).not.toHaveBeenCalled();
	});
});
