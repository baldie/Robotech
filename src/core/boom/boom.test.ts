import { describe, expect, it } from 'vitest';
import {
	BOOM,
	BOOM_LOW_POWER,
	BOOM_SHAKE,
	BOOM_SIZE,
	BOOM_SMALL,
	BOOM_SMALL_LOW_POWER,
	boomLife,
	boomPuff,
	boomPuffs,
	boomShake,
	clearBooms,
	createBoomPuff,
	createBooms,
	liveBooms,
	pickBigBoom,
	startBoom
} from './boom';
import { createDeath, MIA_TIMELINE, miaFxClock, pilotKilled } from '../death/death';

const at = { x: 0, y: 0, z: 0 };

/** Every puff of a boom of `seed` showing at `ageMs`. */
function showing(seed: number, ageMs: number, t = BOOM) {
	const shown = [];
	for (let i = 0; i < boomPuffs(t); i++) {
		const p = createBoomPuff();
		if (boomPuff(t, seed, i, ageMs, p)) shown.push({ ...p, fire: i < t.fire });
	}
	return shown;
}

describe('the big boom (#797)', () => {
	it('is on unless ?bigboom=off', () => {
		expect(pickBigBoom('')).toBe(true);
		expect(pickBigBoom('?bigboom=on')).toBe(true);
		expect(pickBigBoom('?bigboom=off')).toBe(false);
		expect(pickBigBoom('?bigboom=OFF')).toBe(false);
	});

	it('lasts clearly longer than the old 0.6 s star: smoke still up past 2 s, gone by its life', () => {
		expect(BOOM.lifeMs).toBeGreaterThanOrEqual(2000);
		expect(BOOM.lifeMs).toBeLessThanOrEqual(3000);
		for (const seed of [1, 2, 3, 17]) {
			expect(showing(seed, 2200).length).toBeGreaterThan(0);
			expect(showing(seed, BOOM.lifeMs).length).toBe(0);
		}
	});

	it('flashes at once, hot, then rolls from fire into cold smoke', () => {
		const flash = showing(5, 0);
		expect(flash.length).toBeGreaterThan(0);
		expect(flash.every((p) => p.fire && p.heat > 0.95)).toBe(true);
		const mean = (ps: { heat: number }[]) => ps.reduce((s, p) => s + p.heat, 0) / ps.length;
		const early = mean(showing(5, 200));
		const mid = mean(showing(5, 900));
		const late = mean(showing(5, 1800));
		expect(early).toBeGreaterThan(mid);
		expect(mid).toBeGreaterThan(late);
		expect(late).toBeLessThan(0.05);
		// By the end it is smoke: some of the smoke puffs are out by half a second.
		expect(showing(5, 500).some((p) => !p.fire)).toBe(true);
	});

	it('is bigger than the old star (26 m) and billows: the cloud grows, then rises', () => {
		const extent = (ms: number) =>
			Math.max(...showing(9, ms).map((p) => Math.hypot(p.x, p.z) + p.radius));
		expect(extent(600)).toBeGreaterThan(26);
		expect(extent(1600)).toBeGreaterThan(extent(300));
		const height = (ms: number) => {
			const ps = showing(9, ms);
			return ps.reduce((s, p) => s + p.y, 0) / ps.length;
		};
		expect(height(2200)).toBeGreaterThan(height(400));
	});

	it('every puff is finite and sized, on either power level', () => {
		for (const t of [BOOM, BOOM_LOW_POWER])
			for (let ms = 0; ms < t.lifeMs; ms += 50)
				for (const p of showing(3, ms, t)) {
					for (const v of [p.x, p.y, p.z, p.radius, p.alpha, p.heat, p.age])
						expect(Number.isFinite(v)).toBe(true);
					expect(p.radius).toBeGreaterThan(0);
					expect(p.alpha).toBeGreaterThanOrEqual(0);
					expect(p.alpha).toBeLessThanOrEqual(1);
					expect(p.heat).toBeGreaterThanOrEqual(0);
					expect(p.heat).toBeLessThanOrEqual(1);
				}
	});

	it('is cheap on phones: fewer puffs, fewer at once', () => {
		expect(boomPuffs(BOOM_LOW_POWER)).toBeLessThan(boomPuffs(BOOM));
		expect(BOOM_LOW_POWER.capacity).toBeLessThan(BOOM.capacity);
		// The hard caps (#1303): every boom in the game at once, both rings, is at most 300 quads in two draw calls.
		const all = (big: typeof BOOM, small: typeof BOOM) =>
			boomPuffs(big) * big.capacity + boomPuffs(small) * small.capacity;
		expect(all(BOOM, BOOM_SMALL)).toBeLessThanOrEqual(300);
		expect(all(BOOM_LOW_POWER, BOOM_SMALL_LOW_POWER)).toBeLessThanOrEqual(100);
	});

	it('pools its booms: a hard cap, the oldest let go, the finished dropped', () => {
		const b = createBooms(BOOM);
		expect(liveBooms(b, 0)).toBe(0);
		for (let i = 0; i < 10; i++) startBoom(b, at, i * 10);
		expect(b.count).toBe(BOOM.capacity);
		expect(b.data.length).toBe(BOOM.capacity * 7);
		expect(liveBooms(b, 100)).toBe(BOOM.capacity);
		expect(liveBooms(b, 90 + BOOM.lifeMs)).toBe(0);
		startBoom(b, at, 0);
		clearBooms(b);
		expect(liveBooms(b, 1)).toBe(0);
	});

	it('shakes the view by distance, a fraction of it under reduced motion', () => {
		expect(boomShake(0, false)).toBeCloseTo(BOOM_SHAKE.max);
		expect(boomShake(BOOM_SHAKE.near, false)).toBeCloseTo(BOOM_SHAKE.max);
		expect(boomShake(150, false)).toBeLessThan(boomShake(60, false));
		expect(boomShake(150, false)).toBeGreaterThan(0);
		expect(boomShake(BOOM_SHAKE.far, false)).toBe(0);
		expect(boomShake(5000, false)).toBe(0);
		expect(boomShake(0, true)).toBeCloseTo(BOOM_SHAKE.max * BOOM_SHAKE.reducedMotion);
		expect(boomShake(0, true)).toBeGreaterThan(0);
	});

	it('sizes every other explosion off the kill’s (#1303): bigger reaches further and rolls on longer', () => {
		const extent = (size: number, ms: number) => {
			let far = 0;
			for (let i = 0; i < boomPuffs(BOOM); i++) {
				const p = createBoomPuff();
				if (boomPuff(BOOM, 4, i, ms, p, size)) far = Math.max(far, Math.hypot(p.x, p.z) + p.radius);
			}
			return far;
		};
		expect(extent(BOOM_SIZE.collapse, 600)).toBeGreaterThan(extent(BOOM_SIZE.kill, 600));
		expect(extent(BOOM_SIZE.missile, 300)).toBeLessThan(extent(BOOM_SIZE.kill, 300) / 3);
		const b = createBooms(BOOM);
		startBoom(b, at, 0, { size: BOOM_SIZE.collapse, dust: 0.75 });
		expect(boomLife(b, b.head)).toBeGreaterThan(BOOM.lifeMs);
		expect(b.data[b.head * 7 + 6]).toBe(0.75);
		startBoom(b, at, 0, { size: BOOM_SIZE.hull, dust: 3 });
		expect(boomLife(b, b.head)).toBeLessThan(BOOM.lifeMs);
		expect(b.data[b.head * 7 + 6]).toBe(1);
	});

	it('scales an Invid explosion to half the intruder’s width and height (#3693)', () => {
		const bounds = (size: number) => {
			let width = 0;
			let minY = Infinity;
			let maxY = -Infinity;
			const life = BOOM.lifeMs * Math.min(1.6, Math.max(0.55, Math.sqrt(size)));
			for (let k = 0; k <= 40; k++) {
				const ms = (k / 40) * life;
				for (let i = 0; i < boomPuffs(BOOM); i++) {
					const p = createBoomPuff();
					if (!boomPuff(BOOM, 7, i, ms, p, size)) continue;
					width = Math.max(width, Math.hypot(p.x, p.z) + p.radius);
					minY = Math.min(minY, p.y - p.radius);
					maxY = Math.max(maxY, p.y + p.radius);
				}
			}
			return { width, height: maxY - minY };
		};
		const kill = bounds(BOOM_SIZE.kill);
		const invid = bounds(BOOM_SIZE.invid);
		expect(invid.width / kill.width).toBeCloseTo(0.5, 4);
		expect(invid.height / kill.height).toBeCloseTo(0.5, 4);
		const small = bounds(BOOM_SIZE.invidSmall);
		expect(small.width / invid.width).toBeCloseTo(0.6, 4);
		expect(small.height / invid.height).toBeCloseTo(0.6, 4);
		expect(BOOM_SIZE.kill).toBe(1);
	});

	it('a short boom over before an older long one never cuts the long one off', () => {
		const b = createBooms(BOOM);
		startBoom(b, at, 0, { size: BOOM_SIZE.collapse });
		startBoom(b, at, 10, { size: BOOM_SIZE.hull });
		expect(liveBooms(b, BOOM.lifeMs)).toBe(2);
		expect(liveBooms(b, BOOM.lifeMs * 1.6)).toBe(0);
	});
});

describe('a boom born in the MIA slow blow (#1604 review)', () => {
	// A round already in flight blows a car 600 ms after the killing blow: the
	// city steps at full rate through the slow motion, while the booms are drawn
	// on the effects' clock, which runs at a quarter speed then holds.
	const killed = pilotKilled(createDeath(), 10_000, at, null);
	const bornAt = 10_600;
	const fx = (clock: number) => miaFxClock(killed, clock, MIA_TIMELINE);

	it('stamped on the effects’ clock, it shows at once and plays on through the slow blow', () => {
		const b = createBooms();
		startBoom(b, at, fx(bornAt), { size: BOOM_SIZE.car });
		expect(liveBooms(b, fx(bornAt))).toBe(1);
		expect(liveBooms(b, fx(bornAt + 200))).toBe(1);
		const birth = b.data[3]!;
		expect(showing(1, fx(bornAt + 200) - birth).length).toBeGreaterThan(0);
	});

	it('stamped on the run’s clock, it would never show: the screen’s clock never reaches its birth', () => {
		const b = createBooms();
		startBoom(b, at, bornAt, { size: BOOM_SIZE.car });
		for (const clock of [bornAt, bornAt + 400, bornAt + 5_000])
			expect(fx(clock)).toBeLessThan(bornAt);
		expect(showing(1, fx(bornAt + 5_000) - bornAt)).toEqual([]);
	});
});
