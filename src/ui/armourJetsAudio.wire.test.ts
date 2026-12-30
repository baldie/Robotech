import { beforeEach, describe, expect, it, vi } from 'vitest';

const jets = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	jump: vi.fn(),
	frame: vi.fn()
}));
vi.mock('./armourJetsAudio', () => ({
	createArmourJetsAudio: () => {
		jets.made();
		return { warm: jets.warm, jump: jets.jump, frame: jets.frame, gliding: false, burning: false };
	}
}));

import { ARMOUR } from '../core/drive/armour';
import { armourBurnGain, armourGlideGain } from '../core/audio/armourJets';
import { wireArmourJetsAudio } from './armourJetsAudio.wire';
import type { SoundFrameCtx, SoundWireDeps } from './soundWire';

const wire = (search = '') =>
	wireArmourJetsAudio({
		engine: {},
		search,
		onEarth: true,
		lowPower: () => false
	} as unknown as SoundWireDeps);

const armour = { t: ARMOUR.changeMs, k: 1, up: true, hover: true };
const gliding = { vx: ARMOUR.legs.jog, vz: 0, dead: false, armour };
const ctx = (over: object = {}) =>
	({
		run: { tank: {}, drive: gliding },
		rules: { drive: { code: { ARMOUR } } },
		paused: false,
		ended: null,
		...over
	}) as unknown as SoundFrameCtx;

beforeEach(() => vi.clearAllMocks());

describe('wireArmourJetsAudio (#3449, #3721)', () => {
	it('loads and warms once on Earth, then follows the glide and falls silent when paused, over or off Earth', async () => {
		const w = wire();
		w.frame!(ctx({ run: { drive: gliding } }));
		expect(jets.made).not.toHaveBeenCalled();
		w.frame!(ctx());
		await vi.waitFor(() => expect(jets.warm).toHaveBeenCalledTimes(1));
		const level = armourGlideGain(gliding as never, ARMOUR.legs.jog);
		expect(level).toBeGreaterThan(0);
		w.frame!(ctx());
		w.frame!(ctx({ paused: true }));
		w.frame!(ctx({ ended: 0 }));
		w.frame!(ctx({ run: { drive: gliding } }));
		expect(jets.frame.mock.calls).toEqual([
			[level, 0],
			[0, 0],
			[0, 0],
			[0, 0]
		]);
		expect(jets.made).toHaveBeenCalledTimes(1);
	});

	it('follows the jump’s burn, and falls silent when paused or reset mid-burn', async () => {
		const w = wire();
		w.frame!(ctx());
		await vi.waitFor(() => expect(jets.warm).toHaveBeenCalled());
		const jumping = { ...gliding, armour: { ...armour, hover: false, burnMs: 300 } };
		const burn = armourBurnGain(jumping as never);
		expect(burn).toBeGreaterThan(0);
		const up = ctx({ run: { tank: {}, drive: jumping } });
		w.frame!(up);
		w.frame!({ ...up, paused: true });
		w.frame!(up);
		w.reset!();
		expect(jets.frame.mock.calls).toEqual([
			[0, burn],
			[0, 0],
			[0, burn],
			[0, 0]
		]);
	});

	it('kicks on a jump in place of the hop', async () => {
		const w = wire();
		expect(w.jump(3)).toBe(true);
		await vi.waitFor(() => expect(jets.warm).toHaveBeenCalled());
		expect(w.jump(7)).toBe(true);
		expect(jets.jump.mock.calls).toEqual([[7]]);
	});

	it('?armourjets=off loads nothing and leaves the jump to the old hop', () => {
		const w = wire('?armourjets=off');
		w.frame!(ctx());
		expect(w.jump(3)).toBe(false);
		expect(jets.made).not.toHaveBeenCalled();
	});
});
