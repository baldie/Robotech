import { describe, expect, it } from 'vitest';
import {
	afterDeath,
	armourHits,
	canAfford,
	capacityTicks,
	clockText,
	createWallet,
	damageScale,
	earnDoll,
	ECONOMY,
	joinerWallet,
	maxed,
	NO_LEVELS,
	pay,
	pickEconomy,
	priceOf,
	rateScale,
	refillScale,
	secondsLeft,
	spentOnUpgrades,
	STORE_ITEMS,
	UPGRADES,
	type Wallet
} from './economy';

const holding = (dolls: number, levels: Partial<Wallet['levels']> = {}): Wallet => ({
	dolls,
	levels: { ...NO_LEVELS, ...levels }
});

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

	it("prices David's table: flat supplies, three levels a line, all maxed about 125", () => {
		const w = createWallet();
		expect([priceOf(w, 'swarm'), priceOf(w, 'rockets'), priceOf(w, 'beacon')]).toEqual([4, 5, 16]);
		expect(ECONOMY.levels.rate).toEqual([6, 10, 14]);
		expect(ECONOMY.levels.armour).toEqual([8, 12, 16]);
		const all = UPGRADES.reduce((n, u) => n + ECONOMY.levels[u].reduce((a, b) => a + b, 0), 0);
		expect(all).toBe(126);
	});

	it('adds each doll’s worth, and pays only from what is there', () => {
		let w = createWallet();
		w = earnDoll(w, 2);
		w = earnDoll(w, 4);
		expect(w.dolls).toBe(6);
		expect(canAfford(w, 'swarm')).toBe(true);
		expect(pay(w, 'beacon')).toBeNull();
		expect(pay(w, 'swarm')!.dolls).toBe(2);
	});

	it('raises an upgrade a level a buy at the next level’s price, and sells nothing past 3', () => {
		let w = holding(60);
		for (const price of [6, 10, 14]) {
			expect(priceOf(w, 'damage')).toBe(price);
			const before = w.dolls;
			w = pay(w, 'damage')!;
			expect(w.dolls).toBe(before - price);
		}
		expect(w.levels.damage).toBe(3);
		expect(maxed(w, 'damage')).toBe(true);
		expect(priceOf(w, 'damage')).toBeNull();
		expect(pay(w, 'damage')).toBeNull();
		expect(w.levels.rate).toBe(0);
	});

	it('turns levels into the gun’s rate, meter, damage and the hull’s hits', () => {
		const w = holding(0, { rate: 3, capacity: 3, damage: 3, armour: 3 });
		// 1,200 a minute, then 1,440, 1,680, 1,920.
		expect([0, 1, 2, 3].map((k) => 1200 * rateScale(holding(0, { rate: k })))).toEqual([
			1200, 1440, 1680, 1920
		]);
		expect([0, 1, 2, 3].map((k) => 10 + capacityTicks(holding(0, { capacity: k })))).toEqual([
			10, 13, 16, 19
		]);
		expect(damageScale(w)).toBeCloseTo(1.75);
		expect([0, 1, 2, 3].map((k) => 3 + armourHits(holding(0, { armour: k })))).toEqual([
			3, 4, 5, 6
		]);
		expect(rateScale(null)).toBe(1);
	});

	it('refills a bigger gun meter as much faster: empty to full takes as long (#1822 review 1)', () => {
		const base = 10;
		for (let k = 0; k <= 3; k++) {
			const w = holding(0, { capacity: k });
			const full = base + capacityTicks(w);
			const seconds = full / (3.5 * refillScale(w, base));
			expect(seconds).toBeCloseTo(base / 3.5);
		}
	});

	it('takes every level on a single-player death, one a line in co-op, and keeps the Protoculture', () => {
		const w: Wallet = {
			...holding(23, { rate: 3, capacity: 1, damage: 0, armour: 2 }),
			beacon: 'held'
		};
		expect(afterDeath(w, 1)).toEqual({ dolls: 23, levels: NO_LEVELS });
		expect(afterDeath(w, 2)).toEqual({
			dolls: 23,
			levels: { rate: 2, capacity: 0, damage: 0, armour: 1 }
		});
	});

	it('starts a late joiner with the poorest living player’s levels and Protoculture', () => {
		const rich = holding(5, { rate: 3, damage: 2 });
		const poor = holding(31, { armour: 1 });
		expect(spentOnUpgrades(rich)).toBe(6 + 10 + 14 + 6 + 10);
		expect(joinerWallet([rich, poor])).toEqual({ dolls: 31, levels: poor.levels });
		expect(joinerWallet([holding(7.6)]).dolls).toBe(7);
		expect(joinerWallet([])).toEqual(createWallet());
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
