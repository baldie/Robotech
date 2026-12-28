import { describe, expect, it } from 'vitest';
import { CAR_FUSE } from '../drive/fuse';
import { CAR_BLAST, CarDamage, blastFalloff, pickCarBlast } from './carBlast';

describe('cars blow up under fire (#479)', () => {
	it('is on unless the kill switch says off', () => {
		expect(pickCarBlast('')).toBe(true);
		expect(pickCarBlast('?carblast=on')).toBe(true);
		expect(pickCarBlast('?carblast=off')).toBe(false);
		expect(pickCarBlast('?carblast=0')).toBe(false);
	});

	it('a car takes its hit points in rounds; the last lights it, and it blows CAR_FUSE on (#1853)', () => {
		const d = new CarDamage<string>(3);
		d.shoot('a', 0);
		d.shoot('a', 50);
		expect(d.frame(60)).toEqual([
			{ key: 'a', kind: 'hit', at: 0 },
			{ key: 'a', kind: 'hit', at: 50 }
		]);
		expect(d.hits('a')).toBe(2);
		expect(d.isWreck('a')).toBe(false);
		d.shoot('a', 100);
		expect(d.frame(100)).toEqual([{ key: 'a', kind: 'ignite', at: 100 }]);
		expect(d.isWreck('a')).toBe(false);
		expect(d.isBurning('a')).toBe(true);
		expect([...d.burning()]).toEqual(['a']);
		expect(d.frame(100 + CAR_FUSE.ms - 1)).toEqual([]);
		expect(d.frame(100 + CAR_FUSE.ms)).toEqual([
			{ key: 'a', kind: 'blast', at: 100 + CAR_FUSE.ms }
		]);
		expect(d.isWreck('a')).toBe(true);
		expect(d.isBurning('a')).toBe(false);
		expect(d.wrecked).toBe(1);
	});

	it('counts a round only once it lands, in the order they land', () => {
		const d = new CarDamage<string>(2);
		d.shoot('a', 300);
		d.shoot('b', 100);
		expect(d.frame(50)).toEqual([]);
		expect(d.frame(200)).toEqual([{ key: 'b', kind: 'hit', at: 100 }]);
		expect(d.hits('a')).toBe(0);
		expect(d.frame(300)).toEqual([{ key: 'a', kind: 'hit', at: 300 }]);
	});

	it('a wreck takes no more, and blows only once, however many rounds were in the air', () => {
		const d = new CarDamage<string>(2);
		for (let i = 0; i < 6; i++) d.shoot('a', i * 50);
		// Burning, the rounds after the one that lit it still ring, and change nothing (#1853).
		expect(d.frame(1000).map((h) => h.kind)).toEqual(['hit', 'ignite', 'hit', 'hit', 'hit', 'hit']);
		const out = d.frame(50 + CAR_FUSE.ms);
		expect(out.filter((h) => h.kind === 'blast')).toHaveLength(1);
		expect(out).toHaveLength(1);
		d.shoot('a', 10_000);
		expect(d.frame(20_000)).toEqual([]);
	});

	it('a heavy hit counts for more: two missiles on a car blow it', () => {
		const d = new CarDamage<string>();
		d.shoot('a', 0, CAR_BLAST.missileDamage);
		// The first dents it (#890).
		expect(d.frame(0)[0]!.kind).toBe('dent');
		d.shoot('a', 10, CAR_BLAST.missileDamage);
		expect(d.frame(10)[0]!.kind).toBe('ignite');
		// Nothing for nothing.
		d.shoot('b', 0, 0);
		expect(d.frame(20)).toEqual([]);
	});

	it('takes a burst of a little under a second of the gun pod', () => {
		// 20 rounds a second (core/gun GUN): between half a second and a second on it.
		expect(CAR_BLAST.hp / 20).toBeGreaterThanOrEqual(0.5);
		expect(CAR_BLAST.hp / 20).toBeLessThanOrEqual(1);
		expect(CAR_BLAST.missileDamage).toBeLessThan(CAR_BLAST.hp);
		expect(2 * CAR_BLAST.missileDamage).toBeGreaterThanOrEqual(CAR_BLAST.hp);
	});

	it('dents once, on the hit that takes it to dentAt, and says where it struck (#890)', () => {
		const d = new CarDamage<string>(5, 2);
		const at = { x: 1, y: 0.5, z: 2 };
		for (let i = 0; i < 5; i++) d.shoot('a', i * 50, 1, at);
		expect(d.frame(1000).map((h) => h.kind)).toEqual(['hit', 'dent', 'hit', 'hit', 'ignite']);
		d.reset();
		d.shoot('a', 0, 1, at);
		expect(d.frame(0)).toEqual([{ key: 'a', kind: 'hit', at: 0, point: at }]);
		// One heavy hit past it dents; one past hp lights it, never both.
		d.shoot('b', 0, 3);
		d.shoot('c', 0, 9);
		expect(d.frame(1).map((h) => h.kind)).toEqual(['dent', 'ignite']);
	});

	it('dents before it blows', () => {
		expect(CAR_BLAST.dentAt).toBeGreaterThan(0);
		expect(CAR_BLAST.dentAt).toBeLessThan(CAR_BLAST.hp);
	});

	it('a new run makes every car whole and drops the rounds in the air', () => {
		const d = new CarDamage<string>(1);
		d.shoot('a', 0);
		d.frame(0);
		d.shoot('b', 100);
		d.shoot('c', 0, 5);
		d.frame(0);
		d.reset();
		expect(d.isBurning('c')).toBe(false);
		expect(d.isWreck('a')).toBe(false);
		expect(d.hits('a')).toBe(0);
		expect(d.frame(1000)).toEqual([]);
	});

	it('is heard loud near and fading far, and not at all past its farthest', () => {
		expect(blastFalloff(0)).toBe(1);
		expect(blastFalloff(CAR_BLAST.halfAt)).toBeCloseTo(0.5, 9);
		expect(blastFalloff(300)).toBeLessThan(blastFalloff(100));
		expect(blastFalloff(CAR_BLAST.farthest)).toBe(0);
		expect(blastFalloff(NaN)).toBe(0);
	});

	it('carries who set it off from the emptying hit to the blast, never overwritten while burning (#3571)', () => {
		const d = new CarDamage<string>(3);
		d.shoot('a', 0, 2);
		d.shoot('a', 50, 1, undefined, 'scout');
		d.shoot('a', 100, 5);
		expect(d.frame(100).map((h) => h.kind)).toEqual(['hit', 'ignite', 'hit']);
		expect(d.fuseOf('a')).toEqual({ until: 50 + CAR_FUSE.ms, by: 'scout' });
		expect(d.frame(50 + CAR_FUSE.ms)).toEqual([
			{ key: 'a', kind: 'blast', at: 50 + CAR_FUSE.ms, who: 'scout' }
		]);
		// Weakened by an Invid, emptied by the player: the blast carries no Invid.
		d.shoot('b', 0, 2, undefined, 'scout');
		d.shoot('b', 50, 1);
		d.frame(50);
		expect(d.fuseOf('b')).toEqual({ until: 50 + CAR_FUSE.ms });
		const [blew] = d.frame(50 + CAR_FUSE.ms);
		expect(blew).toEqual({ key: 'b', kind: 'blast', at: 50 + CAR_FUSE.ms });
		expect('who' in blew!).toBe(false);
	});
});
