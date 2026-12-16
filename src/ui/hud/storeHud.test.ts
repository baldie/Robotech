import { describe, expect, it } from 'vitest';
import { STORE_ITEMS } from '../../core/economy/economy';
import { readyKey, storeChips, storeKey } from './storeHud';

describe('the store’s glyphs (#1616, #1687)', () => {
	it('1 to 4 and N on the keyboard; the d-pad clockwise from up and Back on a pad; none on touch', () => {
		const keys = (device: 'mouse' | 'gamepad' | 'touch') =>
			STORE_ITEMS.map((_, i) => storeKey(i, device));
		expect(keys('mouse')).toEqual(['1', '2', '3', '4']);
		expect(keys('gamepad')).toEqual(['▲', '▶', '▼', '◀']);
		expect(keys('touch')).toEqual([null, null, null, null]);
		expect(readyKey('mouse')).toBe('N');
		expect(readyKey('gamepad')).toBe('Back');
		expect(readyKey('touch')).toBeNull();
	});

	it('puts the pad’s glyph on each chip, in STORE_ITEMS order', () => {
		const prices = { beacon: 1, swarm: 2, rockets: 3, max: 4 };
		const chips = storeChips(prices, () => null, 'gamepad');
		expect(chips.map((c) => [c.item, c.key])).toEqual([
			['beacon', '▲'],
			['swarm', '▶'],
			['rockets', '▼'],
			['max', '◀']
		]);
	});
});
