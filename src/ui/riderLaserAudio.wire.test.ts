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
	DAMAGE_TRACERS: [{ rim: [1, 0.71, 0.24], core: [1, 0.98, 0.84] }],
	createGunView: () => ({
		fire: () => undefined,
		tint: () => undefined,
		frame: () => undefined,
		reset: () => undefined
	})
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

const framed = (
	blaster: unknown = BLASTER,
	levels?: { blaster: number; gun: number; missiles: number }
) =>
	({
		run: levels ? { trucks: { gates: [0], levels } } : {},
		rules: { blaster }
	}) as unknown as SoundFrameCtx;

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

describe('wireRiderLaserAudio (#3708, #3469)', () => {
	it('warms owned upgrade clips on Earth and routes weapon and level for blaster, saddle and armour gun', async () => {
		const w = wire({ onEarth: true });
		w.frame!(framed(BLASTER));
		await vi.waitFor(() => expect(audio.warm).toHaveBeenCalledWith());
		expect(audio.warm).toHaveBeenCalledWith('one_blast');

		// Buying upgrades at Lunk's truck immediately warms the matching upgrade clips.
		audio.warm.mockClear();
		w.frame!(framed(BLASTER, { blaster: 2, gun: 3, missiles: 0 }));
		expect(audio.warm).toHaveBeenCalledWith();
		expect(audio.warm).toHaveBeenCalledWith('earth_shot_level_2');
		expect(audio.warm).toHaveBeenCalledWith('earth_armour_shot_level_3');

		const fallback = vi.fn();
		const blasterView = wireBlaster({
			scene: {} as Scene,
			gunFx: {} as never,
			sound: {
				blaster: (shotSound) => {
					if (!w.fire(shotSound?.weapon, shotSound?.level)) fallback();
				},
				overheat: vi.fn(),
				dry: vi.fn()
			}
		});
		const armourWire: Pick<ArmourWireDeps, 'gun'> = {
			gun: (b) => blasterView.step(b, { weapon: 'armour', level: 3 })
		};

		// 1. Hand blaster on foot at level 2
		blasterView.step({ shot, ping: { at: shot.from, reach: 30 } }, { weapon: 'blaster', level: 2 });
		// 2. Saddle gun on the Cyclone (always level 0)
		blasterView.step({ shot, saddle: true }, { weapon: 'saddle', level: 0 });
		// 3. Gun in Cyclone armour at level 3
		armourSeen({ shot }, armourWire as ArmourWireDeps);

		expect(audio.fire.mock.calls).toEqual([
			['blaster', 2],
			['saddle', 0],
			['armour', 3]
		]);
		expect(fallback).not.toHaveBeenCalled();

		// Falls back to stand-in chirp only if David's files have not decoded yet.
		audio.fire.mockReturnValueOnce(false);
		blasterView.step({ shot });
		expect(fallback).toHaveBeenCalledTimes(1);

		w.reset!();
		w.stop();
		expect(audio.stop).toHaveBeenCalledTimes(2);

		// After reset, a new run starts back at level 0 and only warms rider_laser and one_blast.
		audio.warm.mockClear();
		w.frame!(framed(BLASTER));
		expect(audio.warm.mock.calls).toEqual([[], ['one_blast']]);
	});

	it('loads nothing and never fires off Earth (Macross City and space stay as before)', () => {
		const w = wire({ onEarth: false });
		w.frame?.(framed(BLASTER, { blaster: 3, gun: 3, missiles: 0 }));
		expect(w.fire('blaster', 3)).toBe(false);
		expect(w.fire('armour', 3)).toBe(false);
		w.stop();
		w.reset?.();
		expect(audio.made).not.toHaveBeenCalled();
	});
});
