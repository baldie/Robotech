import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { DRIVE, hitCar, type CarClass, type Drive, type ParkedCar } from '../drive/drive';
import {
	bonnet,
	CAR_SMOKE,
	carSmokeSources,
	createCarSmoke,
	smokeLevel,
	smokeRate,
	type SmokeSource
} from './carSmoke';
import { newSprite, sample, type Sprite } from './system';

const CLASSES: readonly CarClass[] = ['car', 'sedan', 'van'];

const driven = (cls: CarClass): Drive => ({
	id: 0,
	cls,
	x: 0,
	y: 0,
	z: 0,
	heading: 0,
	health: DRIVE.classes[cls].health,
	dead: false,
	vx: 0,
	vz: 0,
	vy: 0,
	steer: 0,
	seat: 'driver',
	roll: 0,
	pitch: 0,
	gas: 0,
	boost: 0
});

const level = (d: Drive) => smokeLevel(d.health, DRIVE.classes[d.cls].health, d.dead);

/** Births over three seconds from one still car at `lvl`, a 60 Hz frame at a time. */
const births = (lvl: number, cls: CarClass = 'car') => {
	const smoke = createCarSmoke({ lowPower: false, rnd: seeded(1497) });
	const source: SmokeSource = { id: 0, at: { x: 0, y: 1, z: 0 }, cls, level: lvl };
	for (let i = 1; i <= 180; i++) smoke.step(i / 60, 1 / 60, [source]);
	return smoke.system.births;
};

describe('a damaged car smokes by its health (#1497)', () => {
	it('follows the car’s health: none at full, more with each hit, most when dead', () => {
		for (const cls of CLASSES) {
			let d = driven(cls);
			let last = level(d);
			expect(last, cls).toBe(0);
			expect(smokeRate(last), cls).toBe(0);
			for (;;) {
				const hit = hitCar(d);
				d = hit.drive;
				const now = level(d);
				expect(now, `${cls} at ${d.health}`).toBeGreaterThan(last);
				expect(smokeRate(now), `${cls} at ${d.health}`).toBeGreaterThan(smokeRate(last));
				last = now;
				if (hit.died) break;
			}
			expect(last, cls).toBe(1);
			// Its last hit before dying is thick, but less than the wreck.
			const lastHit = smokeLevel(1, DRIVE.classes[cls].health, false);
			expect(lastHit, cls).toBeLessThan(1);
			expect(lastHit, cls).toBeGreaterThanOrEqual(0.5);
		}
	});

	it('is a thin wisp after one hit, thick at the last, heaviest when dead: in puffs', () => {
		const full = births(0);
		const one = births(smokeLevel(2, 3, false));
		const lastHit = births(smokeLevel(1, 3, false));
		const dead = births(smokeLevel(0, 3, true));
		expect(full).toBe(0);
		expect(one).toBeGreaterThan(0);
		expect(lastHit).toBeGreaterThan(one * 1.5);
		expect(dead).toBeGreaterThan(lastHit);
	});

	it('a dead car keeps smoking: still puffing long after it died', () => {
		const smoke = createCarSmoke({ lowPower: false, rnd: seeded(3) });
		const source: SmokeSource = { id: 4, at: { x: 0, y: 1, z: 0 }, cls: 'van', level: 1 };
		for (let i = 1; i <= 60 * 60; i++) smoke.step(i / 60, 1 / 60, [source]);
		const before = smoke.system.births;
		for (let i = 1; i <= 60; i++) smoke.step(60 + i / 60, 1 / 60, [source]);
		expect(smoke.system.births).toBeGreaterThan(before);
		expect(smoke.system.liveCount).toBeLessThanOrEqual(smoke.capacity);
	});

	it('leaves a trail behind a moving car and rises over a still one', () => {
		const puffs = (speed: number) => {
			const smoke = createCarSmoke({ lowPower: false, rnd: seeded(9) });
			for (let i = 1; i <= 120; i++)
				smoke.step(i / 60, 1 / 60, [
					{ id: 0, at: { x: 0, y: 1, z: (i / 60) * speed }, cls: 'car', level: 1 }
				]);
			const { system } = smoke;
			const out: Sprite[] = [];
			for (let i = 0; i < system.liveCount; i++)
				out.push({ ...sample(system, system.live[i]!, 2, newSprite()) });
			return out;
		};
		const moving = puffs(15);
		const zs = moving.map((p) => p.z);
		// Born along the road behind it: spread over metres, all behind where the car is now.
		expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(5);
		for (const z of zs) expect(z).toBeLessThan(30 + 1);
		// Still: the puffs climb over the bonnet.
		const still = puffs(0);
		expect(still.length).toBeGreaterThan(4);
		expect(Math.max(...still.map((p) => p.y))).toBeGreaterThan(1.5);
		for (const p of still) expect(Math.hypot(p.x, p.z)).toBeLessThan(3);
	});

	it('picks the nearest damaged cars, never a whole one, up to its few sources', () => {
		const parked: ParkedCar[] = [0, 1, 2, 3, 4, 5, 6].map((id) => ({
			id,
			item: 'car' as never,
			cls: 'car',
			x: id * 10,
			y: 0,
			z: 0,
			heading: 0,
			hw: 0.9,
			hd: 2,
			h: 1.4
		}));
		const moved = parked.map((p) => ({
			id: p.id,
			x: p.x,
			y: 0,
			z: 0,
			heading: 0,
			// 0 whole; the rest hurt or dead.
			health: p.id === 0 ? 3 : p.id % 3,
			dead: p.id % 3 === 0 && p.id !== 0
		}));
		const at = (id: number) => parked[id];
		const out = carSmokeSources(null, null, moved, at, () => false, { x: 0, y: 0, z: 0 }, 3);
		expect(out.map((s) => s.id)).toEqual([1, 2, 3]);
		expect(out.find((s) => s.id === 3)?.level).toBe(1);
		// A street wreck, never moved, smokes as a dead car.
		const wreck = carSmokeSources(null, null, [], at, (id) => id === 5, { x: 0, y: 0, z: 0 }, 3);
		expect(wreck).toHaveLength(1);
		expect(wreck[0]).toMatchObject({ id: 5, level: 1 });
		// The smoke comes from the bonnet: ahead of the middle, above its base.
		const b = bonnet({ x: 0, y: 0, z: 0, heading: 0, hd: 2, h: 1.4 });
		expect(b.z).toBeGreaterThan(0);
		expect(b.y).toBeGreaterThan(0.5);
		expect(CAR_SMOKE.sources.lowPower).toBeLessThanOrEqual(CAR_SMOKE.sources.desktop);
	});
});
