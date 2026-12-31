import { describe, expect, it } from 'vitest';
import type { Scout } from '../earth/scout';
import {
	GLASS,
	NOTICED_HUM,
	humMix,
	noticedMix,
	noticing,
	pickNoticedHum,
	stepSpool,
	type HumMix
} from './cycloneHum';

const numbers = ({ hz, cutoff, pulseHz, pulseDepth, gain }: HumMix) =>
	[hz, cutoff, pulseHz, pulseDepth, gain].map((v) => Number(v.toFixed(4)));

describe('the hums made in code (#2904, #3468)', () => {
	it('plays on foot while you are noticed, unless switched off', () => {
		expect(pickNoticedHum('')).toBe(true);
		expect(pickNoticedHum('?noticedhum=off')).toBe(false);
	});

	// Read off main before David's own files took the engine over (#4284).
	it("leaves a cracked cell's Glass as it was: 2 s in, then dying away", () => {
		const heard: number[][] = [];
		let up = 0;
		for (let i = 0; i < 300; i++) {
			up = stepSpool(up, i < 120, 1 / 60);
			if (i % 60 === 0) heard.push(numbers(humMix(up)));
		}
		expect(heard).toEqual([
			[104.8906, 1070.3125, 0.2854, 0.9932, 0.0227],
			[224.3281, 2289.0625, 0.6104, 0.587, 0.177],
			[292.8625, 2988.3929, 0.7969, 0.3539, 0.2213],
			[224.6125, 2291.9643, 0.6112, 0.586, 0.1772],
			[156.3625, 1595.5357, 0.4255, 0.8182, 0.1174]
		]);
		expect(GLASS.partials.map((p) => [p.wave, p.ratio, p.cents ?? 0, p.level])).toEqual([
			['sine', 1, -5, 0.5],
			['sine', 1, 5, 0.5],
			['sine', 1.5, 3, 0.3],
			['triangle', 0.5, 0, 0.35],
			['sine', 2.76, 0, 0.1],
			['sine', 2.76, 8, 0.1]
		]);
	});

	it('leaves the noticed hum as it was (#4284)', () => {
		expect([0, 0.25, 0.5, 1].map((level) => numbers(noticedMix(level)))).toEqual([
			[147, 380, 0.65, 0.28, 0],
			[151.5, 515, 1.0125, 0.335, 0.0396],
			[156, 650, 1.375, 0.39, 0.0666],
			[165, 920, 2.1, 0.5, 0.112]
		]);
	});

	it('says how far you are noticed by whichever Invid makes the most of you', () => {
		const scout = (
			state: string,
			sees = false,
			left = 1,
			extra: Partial<Scout> & { seeMs?: number } = {}
		) =>
			({
				...extra,
				alert: { state, sees, ...(extra.seeMs !== undefined ? { seeMs: extra.seeMs } : {}) },
				health: { max: 1, left }
			}) as unknown as Scout;
		expect(noticing(undefined)).toBe(0);
		expect(noticing([scout('unaware')])).toBe(0);
		const glimpse = noticing([scout('unaware', true)]);
		const building = noticing([scout('unaware', true, 1, { seeMs: 250 })]);
		const looking = noticing([scout('unaware', true), scout('heard')]);
		const peeking = noticing([
			scout('heard', false, 1, { mind: { peek: 3 } as unknown as Scout['mind'] })
		]);
		const peekSeen = noticing([
			scout('heard', true, 1, { seeMs: 125, mind: { peek: 3 } as unknown as Scout['mind'] })
		]);
		expect(glimpse).toBeGreaterThan(0);
		expect(building).toBeGreaterThan(glimpse);
		expect(building).toBeLessThan(1);
		expect(looking).toBeGreaterThan(glimpse);
		expect(peeking).toBeGreaterThan(looking);
		expect(peekSeen).toBeGreaterThan(peeking);
		expect(peekSeen).toBeLessThan(1);
		expect(noticing([scout('heard'), scout('spotted')])).toBe(1);
		expect(noticing([scout('spotted', true, 0)])).toBe(0);
		// Every Invid kind scales its glimpse against its own spot time: a fast Trooper climbs further in 200 ms than a slow Enforcer.
		expect(
			noticing([scout('unaware', true, 1, { kind: 'shockTrooper', seeMs: 200 })])
		).toBeGreaterThan(noticing([scout('unaware', true, 1, { kind: 'enforcer', seeMs: 200 })]));
	});

	it('gives the noticed hum its own lower kin of Glass that rises with suspicion (#3468)', () => {
		expect(noticedMix(0).gain).toBe(0);
		const low = noticedMix(0.3);
		const mid = noticedMix(0.6);
		const full = noticedMix(1);
		for (const [a, b] of [
			[low, mid],
			[mid, full]
		] as const) {
			expect(b.hz).toBeGreaterThan(a.hz);
			expect(b.cutoff).toBeGreaterThan(a.cutoff);
			expect(b.pulseHz).toBeGreaterThan(a.pulseHz);
			expect(b.pulseDepth).toBeGreaterThan(a.pulseDepth);
			expect(b.gain).toBeGreaterThan(a.gain);
		}
		// One octave under Glass (294 Hz -> 147 Hz), darker than it, with 2x partials for phone speakers.
		expect(NOTICED_HUM.hz[0]).toBe(GLASS.hz / 2);
		expect(NOTICED_HUM.hz[1]).toBeLessThan(GLASS.hz);
		expect(NOTICED_HUM.cutoff[1]).toBeLessThan(GLASS.cutoff);
		expect(NOTICED_HUM.partials.some((p) => p.ratio === 2)).toBe(true);
	});
});
