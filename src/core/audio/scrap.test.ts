import { describe, expect, it } from 'vitest';
import {
	nextScrapLoop,
	nextScrapTake,
	SALVAGE_DONE_TAKES,
	SALVAGE_LOOP_TAKES,
	SCRAP_AUDIO,
	SCRAP_CLIP_NAMES,
	SCRAP_CLIPS,
	SCRAP_LOOPS,
	SCRAP_ONESHOTS,
	SCRAP_PICKUP_TAKES,
	SCRAP_TURNS_IDLE,
	scrapGain,
	scrapPickupDue,
	scrapStepCues
} from './scrap';

describe('core/audio/scrap (#3465)', () => {
	it('lists all six supplied clips with positive lengths and non-clipping output peaks', () => {
		expect(SCRAP_CLIP_NAMES).toEqual([
			'earth_salvage_loop_1',
			'earth_salvage_loop_2',
			'earth_salvage_done_2',
			'earth_salvage_done_3',
			'earth_salvage_done_4',
			'earth_scrap_pickup'
		]);
		const targets = {
			earth_salvage_loop_1: SCRAP_AUDIO.lufs.work,
			earth_salvage_loop_2: SCRAP_AUDIO.lufs.work,
			earth_salvage_done_2: SCRAP_AUDIO.lufs.done,
			earth_salvage_done_3: SCRAP_AUDIO.lufs.done,
			earth_salvage_done_4: SCRAP_AUDIO.lufs.done,
			earth_scrap_pickup: SCRAP_AUDIO.lufs.pickup
		} as const;
		for (const name of SCRAP_CLIP_NAMES) {
			const clip = SCRAP_CLIPS[name];
			expect(clip.seconds).toBeGreaterThan(0);
			const gain = scrapGain(name, targets[name]);
			expect(gain).toBeGreaterThan(0);
			// Every clip stays strictly below 0 dBFS on worst-case Ogg/AAC true peak.
			const outPeakDb = clip.peakDb + 20 * Math.log10(gain);
			expect(outPeakDb, name).toBeLessThan(0);
		}
		expect(Object.keys(SCRAP_LOOPS)).toEqual([...SALVAGE_LOOP_TAKES]);
		expect(Object.keys(SCRAP_ONESHOTS)).toHaveLength(4);
		// Clatter reward lifts clearly above the tense working loop.
		expect(SCRAP_AUDIO.lufs.done).toBeGreaterThan(SCRAP_AUDIO.lufs.work);
	});

	it('never repeats back to back on working loops or done takes even with constant picks', () => {
		let turns = SCRAP_TURNS_IDLE;
		const loopsSeen: string[] = [];
		for (const pick of [0, 0, 2, 4, 6, 8]) {
			const next = nextScrapLoop(turns, pick);
			if (loopsSeen.length) expect(next.cue.clip).not.toBe(loopsSeen.at(-1));
			expect(next.cue.gain).toBeCloseTo(scrapGain(next.cue.clip, SCRAP_AUDIO.lufs.work), 9);
			loopsSeen.push(next.cue.clip);
			turns = next.turns;
		}
		expect(new Set(loopsSeen)).toEqual(new Set(SALVAGE_LOOP_TAKES));

		let doneLast = -1;
		const doneSeen: string[] = [];
		for (const pick of [0, 3, 6, 9, 10, 11, 12, 14]) {
			const next = nextScrapTake(SALVAGE_DONE_TAKES, doneLast, pick);
			if (doneSeen.length) expect(next.clip).not.toBe(doneSeen.at(-1));
			doneSeen.push(next.clip);
			doneLast = next.index;
		}
		expect(new Set(doneSeen)).toEqual(new Set(SALVAGE_DONE_TAKES));

		// Single-take pickup returns the one clip cleanly until more takes arrive.
		expect(nextScrapTake(SCRAP_PICKUP_TAKES, 0, 5)).toEqual({
			clip: 'earth_scrap_pickup',
			index: 0
		});
	});

	it('groups arriving scrap pieces into one bag-catch play and opens again after pickupGapS', () => {
		expect(scrapPickupDue(null, 1)).toBe(true);
		// 4 pieces arrive 60 ms apart (0.06, 0.12, 0.18 s after the first).
		expect(scrapPickupDue(1, 1.06)).toBe(false);
		expect(scrapPickupDue(1, 1.12)).toBe(false);
		expect(scrapPickupDue(1, 1.18)).toBe(false);
		expect(scrapPickupDue(1, 1 + SCRAP_AUDIO.pickupGapS - 0.01)).toBe(false);
		expect(scrapPickupDue(1, 1 + SCRAP_AUDIO.pickupGapS)).toBe(true);
		// Context reset (time jumping backwards) never wedges the cooldown.
		expect(scrapPickupDue(5, 0.1)).toBe(true);
	});

	it('maps step.scrap events to calibrated working, done and pickup cues', () => {
		const idle = scrapStepCues(undefined, SCRAP_TURNS_IDLE, 10);
		expect(idle).toEqual({
			working: false,
			done: null,
			pickup: null,
			turns: SCRAP_TURNS_IDLE
		});

		const working = scrapStepCues({ working: { x: 1, y: 0, z: 2 } }, SCRAP_TURNS_IDLE, 10);
		expect(working.working).toBe(true);
		expect(working.done).toBeNull();
		expect(working.pickup).toBeNull();

		const done1 = scrapStepCues(
			{ out: { at: { x: 1, y: 0, z: 2 }, pieces: 4 } },
			working.turns,
			15
		);
		expect(done1.working).toBe(false);
		expect(SALVAGE_DONE_TAKES).toContain(done1.done?.clip);
		expect(done1.done?.gain).toBeCloseTo(scrapGain(done1.done!.clip, SCRAP_AUDIO.lufs.done), 9);

		const done2 = scrapStepCues({ out: { at: { x: 1, y: 0, z: 2 }, pieces: 2 } }, done1.turns, 15);
		expect(done2.done?.clip).not.toBe(done1.done?.clip);

		const pickup1 = scrapStepCues({ got: 1 }, done2.turns, 20, true);
		expect(pickup1.pickup).toEqual({
			clip: 'earth_scrap_pickup',
			gain: scrapGain('earth_scrap_pickup', SCRAP_AUDIO.lufs.pickup)
		});

		const suppressed = scrapStepCues({ got: 1 }, pickup1.turns, 21, false);
		expect(suppressed.pickup).toBeNull();
		expect(suppressed.turns).toBe(pickup1.turns);
	});
});
