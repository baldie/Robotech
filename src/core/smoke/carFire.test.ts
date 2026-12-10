import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { CAR_FIRE, createCarFires } from './carFire';
import { newSprite, sample } from './system';

const live = (fires: ReturnType<typeof createCarFires>, now: number) => {
	const out = [];
	const { system } = fires;
	for (let i = 0; i < system.liveCount; i++)
		out.push({ ...sample(system, system.live[i]!, now, newSprite()) });
	return out;
};

describe('a car on fire (#479)', () => {
	it('is quiet until a car blows', () => {
		const fires = createCarFires({ lowPower: false, rnd: seeded(1) });
		fires.step(1, 1);
		expect(fires.system.liveCount).toBe(0);
		expect(fires.busy).toBe(false);
	});

	it('blows a fireball and black smoke at once, then burns and smokes, then is out', () => {
		const fires = createCarFires({ lowPower: false, rnd: seeded(2) });
		fires.ignite({ x: 10, y: 0, z: -4 }, 0);
		fires.step(0.1, 0.1);
		const blast = live(fires, 0.1);
		expect(blast.filter((p) => p.flame).length).toBeGreaterThanOrEqual(CAR_FIRE.fireball.desktop);
		expect(blast.filter((p) => !p.flame).length).toBeGreaterThan(0);
		// Where the car stood.
		for (const p of blast) expect(Math.hypot(p.x - 10, p.z + 4)).toBeLessThan(4);
		// Burning a while on.
		for (let t = 0.2; t <= 4; t += 0.1) fires.step(t, 0.1);
		const burning = live(fires, 4);
		expect(burning.some((p) => p.flame)).toBe(true);
		expect(burning.some((p) => !p.flame)).toBe(true);
		// Out after its smoke, every puff gone.
		const end = CAR_FIRE.smokeS + 8;
		for (let t = 4.1; t <= end; t += 0.1) fires.step(t, 0.1);
		expect(fires.system.liveCount).toBe(0);
		expect(fires.busy).toBe(false);
	});

	it('never holds more than its pool, however many cars go up', () => {
		const fires = createCarFires({ lowPower: true, rnd: seeded(3) });
		for (let i = 0; i < 12; i++) {
			fires.ignite({ x: i * 5, y: 0, z: 0 }, i * 0.2);
			fires.step(i * 0.2 + 0.1, 0.1);
			expect(fires.system.liveCount).toBeLessThanOrEqual(fires.capacity);
		}
	});

	it('costs few triangles: two a puff, fewer on low power', () => {
		const desktop = createCarFires({ lowPower: false, rnd: seeded(4) });
		const low = createCarFires({ lowPower: true, rnd: seeded(4) });
		expect(2 * desktop.capacity).toBeLessThanOrEqual(400);
		expect(low.capacity).toBeLessThan(desktop.capacity);
	});

	it('a new run puts every fire out', () => {
		const fires = createCarFires({ lowPower: false, rnd: seeded(5) });
		fires.ignite({ x: 0, y: 0, z: 0 }, 0);
		fires.step(0.5, 0.5);
		fires.reset();
		expect(fires.system.liveCount).toBe(0);
		expect(fires.busy).toBe(false);
		fires.step(1, 0.5);
		expect(fires.system.liveCount).toBe(0);
	});
});
