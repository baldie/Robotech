import { describe, expect, it } from 'vitest';
import { PICKUP_WORD, pickPickupWord, pickupWordFlight, flightOffset } from './pickupWord';

describe('pickPickupWord (#488)', () => {
	it('is on as standard', () => {
		expect(pickPickupWord('')).toBe(true);
		expect(pickPickupWord('?meters=off')).toBe(true);
		expect(pickPickupWord('?pickupword=smooth')).toBe(true);
	});
	it('?pickupword=off is the kill switch', () => {
		expect(pickPickupWord('?pickupword=off')).toBe(false);
		expect(pickPickupWord('?pickupword= OFF ')).toBe(false);
	});
});

describe('flightOffset', () => {
	it('runs from the word’s centre to the target’s centre', () => {
		const word = { left: 100, top: 200, width: 200, height: 40 };
		const target = { left: 10, top: 500, width: 100, height: 60 };
		expect(flightOffset(word, target)).toEqual({ dx: 60 - 200, dy: 530 - 220 });
	});
	it('stays in place with nowhere to go', () => {
		const word = { left: 100, top: 200, width: 200, height: 40 };
		expect(flightOffset(word, null)).toEqual({ dx: 0, dy: 0 });
		expect(flightOffset(word, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ dx: 0, dy: 0 });
	});
});

describe('pickupWordFlight', () => {
	const offset = { dx: -300, dy: 250 };

	it('takes about 1.2 s and lands at the end', () => {
		const f = pickupWordFlight(offset, false);
		expect(f.duration).toBe(PICKUP_WORD.totalMs);
		expect(PICKUP_WORD.totalMs).toBeGreaterThanOrEqual(1000);
		expect(PICKUP_WORD.totalMs).toBeLessThanOrEqual(1400);
		expect(f.landsAtMs).toBe(PICKUP_WORD.totalMs);
	});

	it('pops in, holds still, then shrinks and fades on its way to the bars', () => {
		const { keyframes } = pickupWordFlight(offset, false);
		const offsets = keyframes.map((k) => k.offset);
		expect(offsets[0]).toBe(0);
		expect(offsets.at(-1)).toBe(1);
		for (let i = 1; i < offsets.length; i++) expect(offsets[i]!).toBeGreaterThan(offsets[i - 1]!);
		const [start, shown, held, landed] = keyframes;
		expect(start!.opacity).toBe(0);
		expect(shown!.opacity).toBe(1);
		expect(held!.opacity).toBe(1);
		expect(held!.transform).toBe(shown!.transform);
		expect(landed!.opacity).toBe(0);
		expect(landed!.transform).toContain('-300px');
		expect(landed!.transform).toContain('250px');
		expect(landed!.transform).toMatch(/scale\(0\.\d+\)/);
	});

	it('moves on twos: every step is stepped, never eased', () => {
		const { keyframes } = pickupWordFlight(offset, false);
		for (const k of keyframes.slice(0, -1)) expect(k.easing).toMatch(/^steps\(/);
	});

	it('under reduced motion it only fades, in place, and lands nowhere', () => {
		const f = pickupWordFlight(offset, true);
		expect(f.duration).toBe(PICKUP_WORD.totalMs);
		expect(f.landsAtMs).toBeNull();
		const transforms = new Set(f.keyframes.map((k) => k.transform));
		expect(transforms.size).toBe(1);
		expect(f.keyframes[0]!.opacity).toBe(0);
		expect(f.keyframes.at(-1)!.opacity).toBe(0);
		expect(Math.max(...f.keyframes.map((k) => k.opacity))).toBe(1);
	});
});

describe('every pickup announces itself (#840)', () => {
	it('is on as standard; ?announce=off is the kill switch', async () => {
		const { pickAnnounce } = await import('./pickupWord');
		expect(pickAnnounce('')).toBe(true);
		expect(pickAnnounce('?pickupword=off')).toBe(true);
		expect(pickAnnounce('?announce=off')).toBe(false);
		expect(pickAnnounce('?announce= OFF ')).toBe(false);
	});
	it('says what each supply refills (card #853 B), and flies it to the bar it fills', async () => {
		const { KIT_WORD, SUPPLY_WORD, supplyBar } = await import('./pickupWord');
		expect(SUPPLY_WORD).toEqual({
			fuel: '+Fuel',
			missiles: '+Missiles',
			dumbfire: '+1 Dumbfire',
			shield: '+Shield'
		});
		expect(KIT_WORD).toBe('Repair kit: mend the hull');
		expect(supplyBar('fuel')).toBe('fuel');
		expect(supplyBar('missiles')).toBe('missiles');
		// The bay is the missiles' row: a dumbfire lands there.
		expect(supplyBar('dumbfire')).toBe('missiles');
		expect(supplyBar('shield')).toBe('shield');
	});
});

describe('a full supply says so (#868)', () => {
	it('is on as standard; ?fullmsg=off is the kill switch', async () => {
		const { pickFullMsg } = await import('./pickupWord');
		expect(pickFullMsg('')).toBe(true);
		expect(pickFullMsg('?announce=off')).toBe(true);
		expect(pickFullMsg('?fullmsg=off')).toBe(false);
		expect(pickFullMsg('?fullmsg= OFF ')).toBe(false);
	});
	it('says what is full, in the pickup words’ style (card #853 B)', async () => {
		const { FULL_WORD } = await import('./pickupWord');
		expect(FULL_WORD).toEqual({
			fuel: 'Fuel full',
			missiles: 'Missile bays full',
			dumbfire: 'Missile bays full',
			shield: 'Shields full'
		});
	});
	it('fades in place, shorter and dimmer than a pickup, on twos', async () => {
		const { fullWordFade, FULL_WORD_LOOK } = await import('./pickupWord');
		const { FULL_NOTICE } = await import('../../core/meters/fullNotice');
		const f = fullWordFade();
		expect(f.duration).toBeLessThan(PICKUP_WORD.totalMs);
		// Gone before the next full word may show.
		expect(f.duration).toBeLessThanOrEqual(FULL_NOTICE.gapMs);
		expect(f.landsAtMs).toBeNull();
		expect(new Set(f.keyframes.map((k) => k.transform)).size).toBe(1);
		expect(f.keyframes[0]!.opacity).toBe(0);
		expect(f.keyframes.at(-1)!.opacity).toBe(0);
		const peak = Math.max(...f.keyframes.map((k) => k.opacity));
		expect(peak).toBe(FULL_WORD_LOOK.opacity);
		expect(peak).toBeLessThan(1);
		for (const k of f.keyframes.slice(0, -1)) expect(k.easing).toMatch(/^steps\(/);
	});
});
