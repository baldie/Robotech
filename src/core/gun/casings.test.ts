import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import {
	CASING,
	casingScale,
	createCasingPool,
	drawn,
	ejectCasing,
	podPort,
	standing,
	stepCasings,
	type CasingStrike
} from './casings';

const PORT = { x: 0, y: 8, z: 0 };
const RIGHT = { x: 1, y: 0, z: 0 };

describe('the GU-11 brass (#2310)', () => {
	it('leaves a bigger gun as far along its side as the gun is bigger (#4479)', () => {
		const pod = { muzzle: { x: 1, y: 2, z: 3 }, barrel: { x: 0, y: 0, z: 1 } };
		const { port } = podPort(pod);
		expect(port).toEqual({ x: 1 + CASING.portOut, y: 2, z: 3 - CASING.portBack });
		expect(podPort({ ...pod, size: 1 }).port).toEqual(port);
		const big = podPort({ ...pod, size: 1.2 }).port;
		expect(big.x - 1).toBeCloseTo(CASING.portOut * 1.2);
		expect(3 - big.z).toBeCloseTo(CASING.portBack * 1.2);
	});

	it('arcs out of the port, strikes the floor, bounces and comes to rest', () => {
		const pool = createCasingPool(8);
		ejectCasing(pool, PORT, RIGHT, 0, seeded(1));
		const c = pool.casings.find((k) => k.live)!;
		let top = c.y;
		const strikes: CasingStrike[] = [];
		for (let i = 0; i < 60 * 4; i++) {
			stepCasings(pool, 1 / 60, strikes);
			top = Math.max(top, c.y);
		}
		expect(top).toBeGreaterThan(PORT.y);
		expect(c.x).toBeGreaterThan(1);
		expect(c.resting).toBe(true);
		expect(c.y).toBeCloseTo(CASING.radius);
		expect(strikes.length).toBeGreaterThanOrEqual(2);
		expect(strikes[0]!.first).toBe(true);
		expect(strikes.slice(1).every((s) => !s.first)).toBe(true);
		expect(strikes[0]!.at.y).toBe(0);
		// Each bounce strikes softer than the one before.
		for (let i = 1; i < strikes.length; i++)
			expect(strikes[i]!.speed).toBeLessThan(strikes[i - 1]!.speed);
	});

	it('times its first strike to the fall: none before it reaches the floor', () => {
		const pool = createCasingPool(8);
		ejectCasing(pool, PORT, RIGHT, 0, () => 0.5);
		const strikes: CasingStrike[] = [];
		let at = 0;
		for (let i = 0; i < 240 && !strikes.length; i++) {
			stepCasings(pool, 1 / 60, strikes);
			at = (i + 1) / 60;
		}
		// Up at CASING.up from 8 m, at 2.0x gravity (#3022): about 1.1 s down.
		const vy = CASING.up;
		const pull = 2 * CASING.gravity;
		const fall = (vy + Math.sqrt(vy * vy + 2 * pull * (PORT.y - CASING.radius))) / pull;
		expect(at).toBeGreaterThan(fall - 0.05);
		expect(at).toBeLessThan(fall + 0.05);
	});

	it('stays bounded past the cap, fading the oldest first and keeping the newest whole', () => {
		const cap = 10;
		const pool = createCasingPool(cap);
		const random = seeded(7);
		for (let i = 0; i < 200; i++) {
			ejectCasing(pool, PORT, RIGHT, 0, random);
			stepCasings(pool, 1 / 60);
			expect(standing(pool)).toBeLessThanOrEqual(cap);
			expect(drawn(pool)).toBeLessThanOrEqual(cap + CASING.fadeSlots);
		}
		const live = pool.casings.filter((c) => c.live).sort((a, b) => b.born - a.born);
		// The newest `cap` stand whole; anything older is fading.
		for (const c of live.slice(0, cap)) expect(c.fadingMs).toBeNull();
		for (const c of live.slice(cap)) expect(c.fadingMs).not.toBeNull();
	});

	it('fades smoothly, then frees its slot', () => {
		const pool = createCasingPool(1);
		ejectCasing(pool, PORT, RIGHT, 0, () => 0.5);
		ejectCasing(pool, PORT, RIGHT, 0, () => 0.5);
		const old = pool.casings.find((c) => c.born === 0)!;
		expect(old.fadingMs).toBe(0);
		let last = casingScale(old);
		expect(last).toBe(1);
		for (let t = 0; t < CASING.fadeMs; t += 50) {
			stepCasings(pool, 0.05);
			if (!old.live) break;
			const s = casingScale(old);
			expect(s).toBeLessThanOrEqual(last);
			expect(last - s).toBeLessThan(0.3);
			last = s;
		}
		stepCasings(pool, 0.1);
		expect(old.live).toBe(false);
		expect(drawn(pool)).toBe(1);
	});

	it('lets those in flight finish once the trigger is let go', () => {
		const pool = createCasingPool(16);
		const random = seeded(3);
		for (let i = 0; i < 5; i++) ejectCasing(pool, PORT, RIGHT, 0, random);
		for (let i = 0; i < 60 * 4; i++) stepCasings(pool, 1 / 60);
		expect(pool.casings.filter((c) => c.live && c.resting)).toHaveLength(5);
	});

	it('falls off a roof edge to the street when the floor under it drops away', () => {
		const pool = createCasingPool(4);
		// A roof at 6 m for x < 1, the street (0 m) beyond.
		const floorAt = (x: number, _z: number, y: number) => (x < 1 && y >= 5.5 ? 6 : 0);
		ejectCasing(pool, { x: 0, y: 8, z: 0 }, RIGHT, 6, () => 0.5);
		const c = pool.casings.find((k) => k.live)!;
		for (let i = 0; i < 60 * 5; i++) stepCasings(pool, 1 / 60, [], floorAt);
		expect(c.x).toBeGreaterThan(1);
		expect(c.resting).toBe(true);
		expect(c.y).toBeCloseTo(CASING.radius);
	});
});
