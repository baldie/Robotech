import { describe, expect, it } from 'vitest';
import { createWallet, STORE_ITEMS, type Wallet } from '../../core/economy/economy';
import { currencyOf, priceText, readyKey, storeChips, storeKey, truckChips } from './storeHud';

describe('the store’s glyphs (#1616, #1687)', () => {
	it('1 to 7 and N on the keyboard; the cursor’s right and Back on a pad; none on touch', () => {
		const keys = (device: 'mouse' | 'gamepad' | 'touch', cursor = 0) =>
			STORE_ITEMS.map((_, i) => storeKey(i, device, cursor));
		expect(keys('mouse')).toEqual(['1', '2', '3', '4', '5', '6', '7']);
		expect(keys('gamepad', 2)).toEqual([null, null, '▶', null, null, null, null]);
		expect(keys('touch')).toEqual(STORE_ITEMS.map(() => null));
		expect(readyKey('mouse')).toBe('N');
		expect(readyKey('gamepad')).toBe('Back');
		expect(readyKey('touch')).toBeNull();
	});

	it('shows each upgrade’s level and next price, and Maxed once bought out (#1822 review 7)', () => {
		const w: Wallet = { dolls: 30, levels: { rate: 0, capacity: 1, damage: 2, armour: 3 } };
		const chips = storeChips(w, null, () => null, 'mouse');
		const line = (item: string) => chips.find((c) => c.item === item)!;
		expect([line('damage').level, priceText(line('damage'))]).toEqual(['2/3', 'next 14']);
		expect([line('capacity').level, priceText(line('capacity'))]).toEqual(['1/3', 'next 10']);
		expect([line('armour').level, priceText(line('armour'))]).toEqual(['3/3', 'Maxed']);
		expect(line('armour').price).toBeNull();
		expect([line('swarm').level, priceText(line('swarm'))]).toEqual([null, '4']);
	});

	it('says what a missile buy replaces before you pay (#1822 review 4)', () => {
		const w = { ...createWallet(), dolls: 10 };
		const salvo = storeChips(w, { kind: 'salvo', level: 2 }, () => null, 'mouse');
		expect(salvo.find((c) => c.item === 'rockets')!.note).toBe('Replaces your Swarm load');
		expect(salvo.find((c) => c.item === 'swarm')!.note).toBeNull();
		// An empty bay replaces nothing.
		const empty = storeChips(w, { kind: 'salvo', level: 0 }, () => null, 'mouse');
		expect(empty.find((c) => c.item === 'rockets')!.note).toBeNull();
	});

	it('gives an owed beacon back for free (#1822 review 3)', () => {
		const w: Wallet = { ...createWallet(), beacon: 'owed' };
		const beacon = storeChips(w, null, () => null, 'mouse').find((c) => c.item === 'beacon')!;
		expect(priceText(beacon)).toBe('Free');
		expect(beacon.note).toBe('Yours, waiting');
	});

	it('rings the pad’s cursor line only on a pad', () => {
		const w = createWallet();
		expect(storeChips(w, null, () => null, 'gamepad', 4).map((c) => c.cursor)).toEqual(
			STORE_ITEMS.map((_, i) => i === 4)
		);
		expect(storeChips(w, null, () => null, 'mouse', 4).some((c) => c.cursor)).toBe(false);
	});
});

describe('a truck’s list on Earth (#2903)', () => {
	const lines = [
		{ item: 'tank', level: { now: 1, of: 2 }, price: 9 },
		{ item: 'mines', level: null, price: 3 }
	] as const;

	it('has a depot’s look and keys, its own goods, and dims what the tank cannot pay for', () => {
		const chips = truckChips(lines, (i) => (i === 'tank' ? 'short' : null), 'mouse');
		expect(chips.map((c) => [c.item, c.key, c.level, priceText(c), c.dim])).toEqual([
			['tank', '1', '1/2', 'next 9', true],
			['mines', '2', null, '3', false]
		]);
		expect(chips[0]!.word).not.toBe(chips[1]!.word);
	});

	it('is Maxed once the biggest tank is bought, ringed by a pad’s cursor, and bare on touch', () => {
		const maxed = [{ item: 'tank', level: { now: 2, of: 2 }, price: null }, lines[1]] as const;
		const pad = truckChips(maxed, () => null, 'gamepad', 1);
		expect(pad.map(priceText)).toEqual(['Maxed', '3']);
		expect(pad.map((c) => [c.key, c.cursor])).toEqual([
			[null, false],
			['▶', true]
		]);
		expect(truckChips(lines, () => null, 'touch').map((c) => c.key)).toEqual([null, null]);
	});

	it('counts and refuses in scrap (#3438), a depot in Protoculture', () => {
		expect(currencyOf({ scrap: 7 })).toEqual({ word: 'scrap', short: 'Not enough scrap' });
		expect(currencyOf({})).toEqual({ word: 'Protoculture', short: 'Not enough Protoculture' });
	});

	it('lists all six truck lines with keys 1 to 6, levels, prices, and no extra explanation (#3439)', () => {
		const six = [
			{ item: 'tank', level: { now: 0, of: 3 }, price: 6 },
			{ item: 'blaster', level: { now: 1, of: 3 }, price: 10 },
			{ item: 'gun', level: { now: 2, of: 3 }, price: 16 },
			{ item: 'missiles', level: { now: 3, of: 3 }, price: null },
			{ item: 'canister', level: null, price: 3 },
			{ item: 'mines', level: null, price: 3 }
		] as unknown as Parameters<typeof truckChips>[0];
		const mouse = truckChips(six, () => null, 'mouse');
		expect(mouse.map((c) => [c.item, c.key, c.level, priceText(c), c.note])).toEqual([
			['tank', '1', '0/3', 'next 6', null],
			['blaster', '2', '1/3', 'next 10', null],
			['gun', '3', '2/3', 'next 16', null],
			['missiles', '4', '3/3', 'Maxed', null],
			['canister', '5', null, '3', null],
			['mines', '6', null, '3', null]
		]);
		expect(mouse.every((c) => typeof c.word === 'string' && c.word.length > 0)).toBe(true);
		expect(new Set(mouse.map((c) => c.word)).size).toBe(6);
		const pad = truckChips(six, () => null, 'gamepad', 4);
		expect(pad.map((c) => c.key)).toEqual([null, null, null, null, '▶', null]);
		expect(truckChips(six, () => null, 'touch').map((c) => c.key)).toEqual([
			null,
			null,
			null,
			null,
			null,
			null
		]);
	});
});
