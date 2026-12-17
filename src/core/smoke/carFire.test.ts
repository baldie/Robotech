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

describe('a car burning on its fuse (#1853)', () => {
	/** Steps the pool from `from` to `to` s, holding `held` on its fire each frame. */
	function burn(
		fires: ReturnType<typeof createCarFires>,
		from: number,
		to: number,
		held: { key: unknown; at: { x: number; y: number; z: number } }[]
	) {
		for (let t = from; t <= to + 1e-9; t += 0.05) {
			for (const h of held) fires.smoulder(h.key, h.at, t);
			fires.step(t, 0.05);
		}
	}

	it('flames and smoke on the car while held, with no fireball, following it', () => {
		const fires = createCarFires({ lowPower: false, rnd: seeded(5) });
		const at = { x: 10, y: 0, z: 0 };
		burn(fires, 0, 2, [{ key: 7, at }]);
		const puffs = live(fires, 2);
		expect(puffs.some((p) => p.flame)).toBe(true);
		expect(puffs.some((p) => !p.flame)).toBe(true);
		// A fuse's few flames, never the blast's ball of them.
		expect(puffs.filter((p) => p.flame).length).toBeLessThan(CAR_FIRE.fireball.desktop);
		// It follows the car: moved 30 m on, its new flames are there.
		burn(fires, 2.05, 4, [{ key: 7, at: { x: 40, y: 0, z: 0 } }]);
		const moved = live(fires, 4).filter((p) => p.flame);
		expect(moved.every((p) => Math.abs(p.x - 40) < 4)).toBe(true);
	});

	it('blows in the fire that burnt on it, and goes out when no longer held', () => {
		const fires = createCarFires({ lowPower: true, rnd: seeded(6) });
		burn(fires, 0, 1, [{ key: 'a', at: { x: 0, y: 0, z: 0 } }]);
		expect(live(fires, 1).some((p) => p.flame)).toBe(true);
		// Low power has one fire: a second burning car never takes it.
		burn(fires, 1.05, 2, [
			{ key: 'a', at: { x: 0, y: 0, z: 0 } },
			{ key: 'b', at: { x: 50, y: 0, z: 0 } }
		]);
		expect(live(fires, 2).every((p) => Math.abs(p.x) < 5)).toBe(true);
		fires.ignite({ x: 0, y: 0, z: 0 }, 2.05, 'a');
		fires.step(2.1, 0.05);
		expect(live(fires, 2.1).filter((p) => p.flame).length).toBeGreaterThanOrEqual(
			CAR_FIRE.fireball.lowPower
		);
		// Let go without a blast (a new run's cars): out, every puff gone in time.
		const other = createCarFires({ lowPower: false, rnd: seeded(7) });
		burn(other, 0, 1, [{ key: 1, at: { x: 0, y: 0, z: 0 } }]);
		expect(other.busy).toBe(true);
		for (let t = 1.05; t <= 12; t += 0.05) other.step(t, 0.05);
		expect(other.system.liveCount).toBe(0);
		expect(other.busy).toBe(false);
	});
});
