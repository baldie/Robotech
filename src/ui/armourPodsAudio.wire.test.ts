import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ARMOUR_PODS, armourPodsGain } from '../core/audio/armourPods';
import { INVID_MOMENTS, momentLevel } from '../core/audio/invidMoments';
import wireArmourPodsAudio from './armourPodsAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const pods = vi.hoisted(() => ({ made: vi.fn(), warm: vi.fn(), open: vi.fn(), stop: vi.fn() }));
vi.mock('./armourPodsAudio', () => ({
	createArmourPodsAudio: () => (pods.made(), pods)
}));

const wire = (search = '', onEarth = true) =>
	wireArmourPodsAudio({
		engine: {},
		search,
		onEarth,
		lowPower: () => false
	} as unknown as SoundWireDeps);
const told = (armour?: object) => ({ step: { armour } }) as unknown as SoundStepCtx;
const riding = { run: { tank: {} }, rules: { drive: {} } } as unknown as SoundFrameCtx;

describe('the armour’s panels heard opening (#4088)', () => {
	beforeEach(() => void vi.clearAllMocks());

	it('plays David’s file once a salvo, as it is pressed and not as its missiles leave', async () => {
		const w = wire();
		w.frame!(riding);
		await vi.waitFor(() => expect(pods.warm).toHaveBeenCalled());
		w.step!(told());
		w.step!(told({ salvo: true }));
		for (const armour of [{ launched: 1, away: true }, { launched: 1 }, { empty: true }])
			w.step!(told(armour));
		expect(pods.open).toHaveBeenCalledTimes(1);
		w.reset!();
		expect(pods.stop).toHaveBeenCalledTimes(1);
	});

	it('is silent off Earth and with the look off', () => {
		for (const w of [wire('?armoursalvo=off'), wire('', false)]) {
			w.frame?.(riding);
			w.step?.(told({ salvo: true }));
		}
		expect(pods.made).not.toHaveBeenCalled();
	});

	it('is higher and lighter than the Battloid’s warning, from the same file', () => {
		expect(INVID_MOMENTS.pods.clips).toEqual([ARMOUR_PODS.clip]);
		expect(ARMOUR_PODS.rate).toBeGreaterThan(1.1);
		expect(armourPodsGain()).toBeLessThan(momentLevel('pods', ARMOUR_PODS.clip));
	});
});
