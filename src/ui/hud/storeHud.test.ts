import { describe, expect, it } from 'vitest';
import { createWallet, STORE_ITEMS, type Wallet } from '../../core/economy/economy';
import { priceText, readyKey, storeChips, storeKey } from './storeHud';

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
