import { describe, expect, it } from 'vitest';
import {
	canAfford,
	clockText,
	createWallet,
	earnDoll,
	ECONOMY,
	pay,
	pickEconomy,
	secondsLeft,
	STORE_ITEMS
} from './economy';

describe('the endless-waves economy (#1616)', () => {
	it('is off unless the menu turns it on', () => {
		expect(pickEconomy('')).toBeNull();
		expect(pickEconomy('?economy=off')).toBeNull();
		expect(pickEconomy('?economy=on')).toBe(ECONOMY);
		// #1686's two layouts, from an old link (#1723).
		expect(pickEconomy('?economy=row')).toBe(ECONOMY);
		expect(pickEconomy('?economy=list')).toBe(ECONOMY);
	});

	it('sells seven lines: the two loads, the beacon, and four upgrades with no max-meter buy', () => {
		expect(STORE_ITEMS).toEqual([
			'swarm',
			'rockets',
			'beacon',
			'rate',
			'capacity',
			'damage',
			'armour'
		]);
		expect(STORE_ITEMS).not.toContain('max');
	});

	it('counts each doll, and pays only from what is there', () => {
		let w = createWallet();
		for (let i = 0; i < 3; i++) w = earnDoll(w);
		expect(w.dolls).toBe(3);
		expect(canAfford(w, 'swarm')).toBe(true);
		expect(pay(w, 'beacon')).toBeNull();
		const after = pay(w, 'swarm')!;
		expect(after.dolls).toBe(3 - ECONOMY.prices.swarm);
		expect(after.upgrades).toBe(0);
	});

	it('counts a max upgrade bought as gear', () => {
		const w = pay({ dolls: 20, upgrades: 0 }, 'max')!;
		expect(w).toEqual({ dolls: 20 - ECONOMY.prices.max, upgrades: 1 });
	});

	it("prices follow Scout's rule: a restock cheapest, the beacon dearest, the upgrade between", () => {
		const p = ECONOMY.prices;
		expect(Math.max(p.swarm, p.rockets)).toBeLessThan(p.max);
		expect(p.max).toBeLessThan(p.beacon);
		expect(STORE_ITEMS).toEqual(['beacon', 'swarm', 'rockets', 'max']);
	});

	it('shows the countdown in whole seconds, rounded up', () => {
		expect(secondsLeft(0)).toBe(45);
		expect(secondsLeft(44_001)).toBe(1);
		expect(secondsLeft(45_000)).toBe(0);
		expect(clockText(45)).toBe('0:45');
		expect(clockText(5)).toBe('0:05');
		expect(clockText(75)).toBe('1:15');
	});
});
