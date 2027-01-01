import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({
	made: vi.fn(),
	warm: vi.fn(),
	step: vi.fn(),
	land: vi.fn(),
	blow: vi.fn(),
	skid: vi.fn(),
	stop: vi.fn()
}));
vi.mock('./armourAudio', () => ({
	createArmourAudio: () => {
		audio.made();
		return audio;
	}
}));

import wireArmourAudio from './armourAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

const wire = (over: Partial<SoundWireDeps> = {}) =>
	wireArmourAudio({
		engine: {},
		search: '',
		onEarth: true,
		lowPower: () => false,
		...over
	} as unknown as SoundWireDeps);
const stepped = (step: object, layout: object | null = null) =>
	({
		step,
		run: { drive: { x: 0, y: 0, z: 0 } },
		rules: { drive: {} },
		layout
	}) as unknown as SoundStepCtx;
const framed = (over: object = {}) =>
	({
		run: { tank: {} },
		rules: { drive: {} },
		paused: false,
		ended: null,
		...over
	}) as unknown as SoundFrameCtx;
const street = {
	streets: [{ axis: 'x', at: 0, width: 10, from: -50, to: 50, paved: [-15, 15] }]
};
const skidding = (x: number, z: number) => ({
	drive: { step: { skid: true, scrape: { at: { x, y: 0, z }, speed: 12 } } }
});
const loaded = async () => {
	const w = wire();
	w.frame!(framed());
	await vi.waitFor(() => expect(audio.warm).toHaveBeenCalled());
	return w;
};

beforeEach(() => vi.clearAllMocks());

describe('wireArmourAudio (#3448, #3721)', () => {
	it('plays each step, landing and blow core tells, and nothing else', async () => {
		const w = await loaded();
		w.step!(stepped({}));
		expect([audio.step, audio.land, audio.blow].flatMap((f) => f.mock.calls)).toEqual([]);
		w.step!(stepped({ armour: { footfall: true } }));
		w.step!(stepped({ armour: { landed: 14 } }));
		w.step!(stepped({ armour: { hurt: true } }));
		expect(audio.step.mock.calls).toEqual([['hard']]);
		expect(audio.land.mock.calls).toEqual([[14, 'hard']]);
		expect(audio.blow).toHaveBeenCalledTimes(1);
	});

	it('skids on paved road or in dirt (including unpaved streets), and stops with the skid, a pause, an ending or a new run', async () => {
		const w = await loaded();
		w.step!(stepped(skidding(0, 0), street));
		w.step!(stepped(skidding(-30, 0), street));
		w.step!(stepped(skidding(0, 30), street));
		w.step!(stepped({}, street));
		w.frame!(framed({ paused: true }));
		w.frame!(framed({ ended: 0 }));
		expect(audio.skid.mock.calls).toEqual([
			[{ surface: 'road', speed: 12 }],
			[{ surface: 'dirt', speed: 12 }],
			[{ surface: 'dirt', speed: 12 }],
			[null],
			[null],
			[null]
		]);
		w.reset!();
		expect(audio.stop).toHaveBeenCalledTimes(1);
	});

	it('loads nothing off Earth or with ?armoursfx=off', () => {
		for (const w of [wire({ onEarth: false }), wire({ search: '?armoursfx=off' })]) {
			w.frame?.(framed());
			w.step?.(stepped({ armour: { footfall: true, hurt: true } }));
		}
		expect(audio.made).not.toHaveBeenCalled();
	});
});
