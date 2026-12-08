import { describe, expect, it } from 'vitest';
import {
	EXPLOSION_END,
	FLASH_LIFE,
	HALO_LIFE,
	pickExplosions,
	RING_END,
	RING_START,
	SPARK_LIFE,
	haloAt,
	ringAt,
	sparkAt
} from './explosion';

describe('pickExplosions', () => {
	it('is on by default, and off restores the plain flash', () => {
		expect(pickExplosions('')).toBe(true);
		expect(pickExplosions('?explosions=on')).toBe(true);
		expect(pickExplosions('?explosions=OFF')).toBe(false);
		expect(pickExplosions('?battle=c&explosions=%20off')).toBe(false);
		expect(pickExplosions('?explosions=banana')).toBe(true);
	});
});

describe('explosion stages', () => {
	it('every stage is over before the slot pops again', () => {
		// Ages are in units of the core's life, which is FLASH_LIFE of a cycle.
		expect(EXPLOSION_END).toBe(Math.max(SPARK_LIFE, RING_END, HALO_LIFE));
		expect(EXPLOSION_END * FLASH_LIFE).toBeLessThan(0.95);
	});

	it('sparks fly out fast, slow down, shorten and fade', () => {
		const ages = [0.05, 0.3, 0.6, 0.9, 1.2];
		const at = ages.map(sparkAt);
		for (let i = 1; i < at.length; i++) {
			expect(at[i]!.reach).toBeGreaterThan(at[i - 1]!.reach);
			expect(at[i]!.fade).toBeLessThan(at[i - 1]!.fade);
			expect(at[i]!.length).toBeLessThan(at[i - 1]!.length);
		}
		// Decelerating: the first step covers more ground than the last.
		expect(at[1]!.reach - at[0]!.reach).toBeGreaterThan(at[4]!.reach - at[3]!.reach);
		// They leave the core's rim behind.
		expect(sparkAt(SPARK_LIFE * 0.9).reach).toBeGreaterThan(1.5);
		expect(sparkAt(-0.01).fade).toBe(0);
		expect(sparkAt(SPARK_LIFE).fade).toBe(0);
	});

	it('the ember ring starts as the core dies, widens and lingers past it', () => {
		expect(ringAt(RING_START - 0.01).fade).toBe(0);
		expect(RING_START).toBeLessThan(1);
		expect(RING_END).toBeGreaterThan(1.5);
		const early = ringAt(RING_START + 0.1),
			late = ringAt(RING_END - 0.1);
		expect(late.radius).toBeGreaterThan(early.radius);
		expect(late.fade).toBeLessThan(early.fade);
		expect(early.radius).toBeGreaterThanOrEqual(0.8);
		expect(ringAt(RING_END).fade).toBe(0);
		// Dimmer than the core it follows: an afterglow, not a second blast.
		expect(early.fade).toBeLessThanOrEqual(0.6);
	});

	it('the halo is a brief, faint wash over the hulls nearby', () => {
		expect(HALO_LIFE).toBeLessThan(0.3);
		expect(haloAt(0).fade).toBeGreaterThan(haloAt(HALO_LIFE / 2).fade);
		expect(haloAt(0).fade).toBeLessThanOrEqual(0.35);
		expect(haloAt(HALO_LIFE).fade).toBe(0);
		expect(haloAt(0).radius).toBeGreaterThan(2.5);
	});
});
