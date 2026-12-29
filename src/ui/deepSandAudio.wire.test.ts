import { beforeEach, describe, expect, it, vi } from 'vitest';

const sand = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	frame: vi.fn(),
	step: vi.fn()
}));
vi.mock('./deepSandAudio', () => ({
	createDeepSandAudio: () => {
		sand.made();
		return { ...sand, churning: false };
	}
}));
vi.mock('../core/city/surface', async (original) => ({
	...(await original<object>()),
	groundSurface: () => 'grass'
}));

import { DEEP_SAND, deepSandWheelsVoice } from '../core/audio/deepSand';
import { LANDING_FULL } from '../core/audio/steps';
import { ARMOUR_FELT } from '../render/armour.wire';
import wireDeepSandAudio from './deepSandAudio.wire';
import type { SoundFootstep, SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const TOP = 34;
/** Deep sand past x = 100, firm before it. */
const rules = {
	storm: { bogAt: (x: number) => (x > 100 ? 0.5 : 0) },
	drive: { tuning: { classes: { cyclone: { top: TOP } } } }
};
const riding = { cls: 'cyclone', x: 200, y: 0, z: 0, vx: 10, vz: 0, boost: 0, air: false };
const wire = () => wireDeepSandAudio({ engine: {} } as unknown as SoundWireDeps);
const frame = (over: object = {}) =>
	({
		run: { drive: riding },
		rules,
		frozen: false,
		paused: false,
		ended: null,
		stormWind: 0.4,
		...over
	}) as unknown as SoundFrameCtx;
const armour = (event: object, over: object = {}) =>
	({
		step: { armour: event },
		run: { drive: riding },
		rules,
		layout: {},
		...over
	}) as unknown as SoundStepCtx;
const foot = (over: object = {}) =>
	({
		at: { x: 200, y: 0, z: 0 },
		surface: 'grass',
		rules,
		...over
	}) as unknown as SoundFootstep;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function loaded() {
	const w = wire();
	w.frame!(frame({ run: {} }));
	await vi.waitFor(() => expect(sand.warm).toHaveBeenCalledTimes(1));
	return w;
}

beforeEach(() => vi.clearAllMocks());

describe('wireDeepSandAudio (#3463, #3721)', () => {
	it('loads nothing without a storm, in still air, or while paused', async () => {
		const w = wire();
		w.frame!(frame({ rules: { drive: rules.drive } }));
		w.frame!(frame({ run: {}, stormWind: 0 }));
		w.frame!(frame({ run: {}, stormWind: null }));
		w.frame!(frame({ paused: true }));
		w.step!(armour({ footfall: true }, { rules: {} }));
		expect(w.footstep!(foot({ rules: {} }))).toBe(false);
		w.reset!();
		await settle();
		expect(sand.made).not.toHaveBeenCalled();
	});

	it('churns under the wheels in live play, and is silent otherwise and on a restart', async () => {
		const w = await loaded();
		w.frame!(frame());
		w.frame!(frame({ paused: true }));
		w.frame!(frame({ frozen: true }));
		w.frame!(frame({ ended: 0 }));
		w.frame!(frame({ run: { drive: { ...riding, x: 0 } } }));
		w.reset!();
		const voice = deepSandWheelsVoice(riding as never, 0.5, TOP);
		expect(voice).not.toBeNull();
		expect(sand.frame.mock.calls).toEqual([[voice], [null], [null], [null], [null], [null]]);
		expect(sand.made).toHaveBeenCalledTimes(1);
	});

	it("takes a boot in deep sand from the floor's own step only once loaded, and leaves the rest", async () => {
		const w = wire();
		expect(w.footstep!(foot())).toBe(false);
		await vi.waitFor(() => expect(sand.warm).toHaveBeenCalled());
		const from = { gain: 0.5, pan: -1 };
		expect(w.footstep!(foot({ landed: 6 }))).toBe(true);
		expect(w.footstep!(foot({ from }))).toBe(true);
		expect(w.footstep!(foot({ surface: 'glass' }))).toBe(false);
		expect(w.footstep!(foot({ at: { x: 0, y: 0, z: 0 } }))).toBe(false);
		expect(sand.step.mock.calls).toEqual([
			[6, undefined],
			[undefined, from]
		]);
	});

	it("weighs the armour's footfalls and landings, on deep sand only", async () => {
		const w = await loaded();
		const weight = DEEP_SAND.step.armourWeight;
		w.step!(armour({ footfall: true }));
		w.step!(armour({ landed: ARMOUR_FELT.landFull / 2 }));
		w.step!(armour({ landed: ARMOUR_FELT.landFull * 2 }));
		w.step!(armour({ jumped: true }));
		w.step!(armour({ footfall: true }, { run: { drive: { ...riding, x: 0 } } }));
		expect(sand.step.mock.calls).toEqual([
			[undefined, undefined, weight],
			[LANDING_FULL / 2, undefined, weight],
			[LANDING_FULL, undefined, weight]
		]);
	});
});
