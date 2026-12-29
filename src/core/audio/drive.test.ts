import { describe, expect, it } from 'vitest';
import {
	DRIVE_CLIP_NAMES,
	DRIVE_SOUND,
	driveCues,
	driveGain,
	idleVoice,
	IDLE_CLIP_NAMES
} from './drive';

describe('the driven car heard (#810)', () => {
	it('slams the door, then turns the key: a start, or a car that will not', () => {
		const start = driveCues({ in: { runs: true } }, 0).cues;
		expect(start.map((c) => c.clip)).toEqual(['car_door_slam', 'car_ignition_1']);
		expect(start[1]!.delayS).toBe(DRIVE_SOUND.keyS);
		const fail = driveCues({ in: { runs: false } }, 1).cues;
		expect(fail.map((c) => c.clip)).toEqual(['car_door_slam', 'car_ignition_fail_2']);
		expect(driveCues({ out: true }, 0).cues.map((c) => c.clip)).toEqual(['car_door_slam']);
		// The Cyclone (#2894) has no doors and no squeal.
		expect(driveCues({ out: true, bike: true }, 0).cues).toEqual([]);
		expect(driveCues({ step: { slide: 9, brake: 30 }, bike: true }, 0).cues).toEqual([]);
	});

	it("leaves the Cyclone's engine to its own hum, and still scrapes and crunches (#2904)", () => {
		const step = { slide: 0, rev: true, died: true, bump: 12 } as const;
		const clips = (heard: Parameters<typeof driveCues>[0]) =>
			driveCues(heard, 0).cues.map((c) => c.clip);
		expect(clips({ in: { runs: true, bike: true } })).toEqual([]);
		expect(clips({ step, bike: true })).toEqual(['car_scrape_1']);
		expect(driveCues({ step, bike: true }, 0).crunch).toBe(true);
		expect(clips({ in: { runs: false, bike: true } })).toEqual([]);
		// A car keeps its own.
		expect(clips({ in: { runs: true } })).toEqual(['car_door_slam', 'car_ignition_1']);
		expect(clips({ step })).toEqual([
			'car_accelerate_1',
			'car_engine_sputtering_1',
			'car_scrape_1'
		]);
	});

	it('leaves the armour’s boot skid to core/audio/armour (#3448), still scraping on wall bumps', () => {
		const scrape = { at: { x: 0, y: 0, z: 0 }, nx: 0, nz: 0, ax: 1, az: 0, speed: 30 };
		const step = { slide: 0, skid: true, scrape } as const;
		expect(driveCues({ step, bike: true }, 0)).toMatchObject({
			cues: [],
			scrape: false,
			crunch: false
		});
		expect(driveCues({ step: { ...step, bump: 4 }, bike: true }, 0)).toMatchObject({
			scrape: true,
			crunch: false
		});
		expect(driveCues({ step: { slide: 0, skid: true }, bike: true }, 0).cues).toEqual([]);
	});

	it('picks every take in turn, by the step', () => {
		const takes = new Set(
			[0, 1, 2, 3].map((n) => driveCues({ in: { runs: true } }, n).cues[1]!.clip)
		);
		expect(takes).toEqual(new Set(['car_ignition_1', 'car_ignition_2', 'car_ignition_3']));
	});

	it('revs on pulling away and sputters as it dies', () => {
		expect(driveCues({ step: { slide: 0, rev: true } }, 0).cues[0]!.clip).toBe('car_accelerate_1');
		expect(driveCues({ step: { slide: 0, died: true } }, 1).cues[0]!.clip).toBe(
			'car_engine_sputtering_2'
		);
		expect(driveCues({ step: { slide: 0 } }, 0).cues).toEqual([]);
	});

	it('squeals on a hard brake or a slide, once while it holds', () => {
		const brake = driveCues({ step: { slide: 0, brake: 15 } }, 0);
		expect(brake.squeal).toBe(true);
		expect(brake.cues[0]!.clip).toBe('tire_squeal_1');
		expect(driveCues({ step: { slide: 5 } }, 0).squeal).toBe(true);
		expect(driveCues({ step: { slide: 5 } }, 0, { squealing: true }).cues).toEqual([]);
		expect(driveCues({ step: { slide: 1, brake: 4 } }, 0).squeal).toBe(false);
	});

	it('scrapes on a bump, crunches on a crash or a hit', () => {
		const scrape = driveCues({ step: { slide: 0, bump: 3 } }, 0);
		expect(scrape.scrape).toBe(true);
		expect(scrape.crunch).toBe(false);
		expect(driveCues({ step: { slide: 0, bump: 3 } }, 0, { scraping: true }).cues).toEqual([]);
		expect(driveCues({ step: { slide: 0, bump: 12 } }, 0, { crash: 9 }).crunch).toBe(true);
		expect(driveCues({ hit: true }, 0).crunch).toBe(true);
	});

	it('idles the van on the truck loop, climbing with speed, silent once dead', () => {
		const still = idleVoice('car', 0, 20, true)!;
		const top = idleVoice('car', 20, 20, true)!;
		expect(still.clip).toBe('car_idling_loop');
		expect(idleVoice('van', 0, 14, true)!.clip).toBe('truck_idling_loop');
		expect(top.rate).toBeGreaterThan(still.rate);
		expect(top.gain).toBeGreaterThan(still.gain);
		expect(idleVoice('sedan', 5, 18, false)).toBeNull();
	});

	it('keeps every gain sane: nothing pushed past +16 dB', () => {
		for (const n of [0, 1, 2]) {
			const all = [
				...driveCues({ in: { runs: true } }, n).cues,
				...driveCues({ in: { runs: false } }, n).cues,
				...driveCues({ step: { slide: 9, rev: true, died: true, bump: 3 } }, n).cues
			];
			for (const c of all) expect(c.gain).toBeLessThan(10 ** (16 / 20));
		}
		for (const name of DRIVE_CLIP_NAMES) expect(name).toMatch(/^(car|tire)_/);
		expect(IDLE_CLIP_NAMES).toEqual(['car_idling_loop', 'truck_idling_loop']);
		expect(driveGain(-20, -24)).toBeCloseTo(10 ** (8 / 20), 6);
	});
});
