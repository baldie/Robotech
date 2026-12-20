import { describe, expect, it } from 'vitest';
import { SHOP_SOUND, shopCue } from './shop';

describe('shopCue', () => {
	it('plays purchase_completed once when a purchase succeeds', () => {
		expect(shopCue({ bought: 'armour' })).toEqual({
			clip: 'purchase_completed',
			gain: SHOP_SOUND.completedGain
		});
	});

	it('plays purchase_failed once when refused for insufficient Protoculture', () => {
		expect(shopCue({ refused: { item: 'armour', why: 'short' } })).toEqual({
			clip: 'purchase_failed',
			gain: SHOP_SOUND.failedGain
		});
	});

	it('stays silent when nothing was bought or refused', () => {
		expect(shopCue(undefined)).toBeNull();
		expect(shopCue({})).toBeNull();
		expect(shopCue({ ready: true })).toBeNull();
	});

	it('stays silent for refusals other than insufficient Protoculture', () => {
		expect(shopCue({ refused: { item: 'armour', why: 'full' } })).toBeNull();
		expect(shopCue({ refused: { item: 'armour', why: 'closed' } })).toBeNull();
		expect(shopCue({ refused: { item: 'armour', why: 'maxed' } })).toBeNull();
	});
});
