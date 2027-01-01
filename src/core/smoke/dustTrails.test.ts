import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { RINGS } from '../earth/land';
import { SCOUT } from '../earth/scout';
import { STORM } from '../earth/storm';
import { townLayout } from '../earth/town';
import { invidCount } from '../earth/waveCounts';
import type { Vec3 } from '../math';
import {
	createDustTrails,
	DUST_TRAILS,
	dustClear,
	dustDrive,
	dustGround,
	dustSpec,
	dustTrailPuffs,
	onStreet,
	pickDustTrails,
	type DustSource
} from './dustTrails';
import { newSprite, overdraw, sample } from './system';

/** Open sand: no streets, no dunes. */
const OPEN = { land: [], streets: [] };
const SAND_X = RINGS.spine + RINGS.sand[1] + 20;
const EYE: Vec3 = { x: SAND_X, y: 2, z: 0 };
const DT = 1 / 60;

/** Something run along z at `speed` for `seconds`, and every puff it left as drawn at the end. */
function ride(
	speed: number,
	{ seconds = 5, lowPower = false, x = SAND_X, n = 1, invid = false, eye = EYE, land = OPEN } = {}
) {
	const trails = createDustTrails(land, { lowPower, rnd: seeded(7) });
	const steps = Math.round(seconds / DT);
	let most = 0;
	for (let k = 1; k <= steps; k++) {
		const sources: DustSource[] = Array.from({ length: n }, (_, i) => ({
			id: i,
			at: { x: x + i * 9, y: 0, z: speed * k * DT },
			speed,
			...(invid ? {} : { cyclone: true as const })
		}));
		trails.step(k * DT, DT, sources, eye);
		most = Math.max(most, trails.system.liveCount);
	}
	const { system } = trails;
	const puffs = Array.from({ length: system.liveCount }, (_, i) => ({
		...sample(system, system.live[i]!, steps * DT, newSprite())
	}));
	return { trails, puffs, most, front: speed * steps * DT };
}
const mean = (l: readonly number[]) => l.reduce((a, b) => a + b, 0) / l.length;

describe('dust trails (#3238)', () => {
	it('is a cone: small at the wheel, wider the further back, and thinner as it goes', () => {
		const { puffs, front } = ride(50);
		const back = (a: number, b: number) => puffs.filter((p) => front - p.z >= a && front - p.z < b);
		const thirds = [back(0, 45), back(45, 90), back(90, 170)];
		const wide = thirds.map((l) => mean(l.map((p) => p.radius)));
		expect(wide[0]).toBeLessThan(wide[1]! * 0.6);
		expect(wide[1]).toBeLessThan(wide[2]! * 0.8);
		expect(Math.min(...puffs.map((p) => p.radius))).toBeLessThan(1);
		// The oldest have all but gone.
		const oldest = puffs.filter((p) => p.age > 0.9);
		expect(oldest.length).toBeGreaterThan(0);
		for (const p of oldest) expect(p.alpha).toBeLessThan(0.02);
	});

	it('grows longer, wider and taller with speed, and there is none at a walk', () => {
		expect(ride(5).puffs).toHaveLength(0);
		const size = [15, 30, 50].map((v) => {
			const { puffs, front } = ride(v);
			return {
				long: Math.max(...puffs.map((p) => front - p.z)),
				wide: Math.max(...puffs.map((p) => p.radius)),
				tall: Math.max(...puffs.map((p) => p.y + p.radius))
			};
		});
		for (const k of ['long', 'wide', 'tall'] as const) {
			expect(size[0]![k]).toBeLessThan(size[1]![k]);
			expect(size[1]![k]).toBeLessThan(size[2]![k]);
		}
	});

	it('fades out once it stops', () => {
		const { trails } = ride(50);
		expect(trails.busy).toBe(true);
		const still = [{ id: 0, at: EYE, speed: 0, cyclone: true as const }];
		for (let t = 5; t < 9; t += 0.1) trails.step(t, 0.1, still, EYE);
		expect(trails.busy).toBe(false);
	});

	it('comes off the whole side of a Cyclone sliding, with no more puffs than its tail (#3587)', () => {
		/** Five seconds of its tail, then `side` on for 0.6 s: the new puffs by then, and the most in the air. */
		const slide = (side?: { x: number; z: number }) => {
			const trails = createDustTrails(OPEN, { lowPower: false, rnd: seeded(7) });
			let most = 0;
			for (let k = 1; k <= 336; k++) {
				const at = { x: SAND_X, y: 0, z: 40 * k * DT };
				const slides = side && k > 300 ? { side } : {};
				trails.step(k * DT, DT, [{ id: 0, at, speed: 40, cyclone: true, ...slides }], EYE);
				most = Math.max(most, trails.system.liveCount);
			}
			const { system } = trails;
			const fresh = Array.from({ length: system.liveCount }, (_, n) => ({
				...sample(system, system.live[n]!, 336 * DT, newSprite())
			})).filter((p) => p.z > 40 * 300 * DT);
			return { fresh, most, wide: mean(fresh.map((p) => p.radius)) };
		};
		const [tail, fan] = [slide(), slide({ x: 1, z: 0 })];
		const spread = ({ fresh }: typeof fan) =>
			Math.max(...fresh.map((p) => p.x)) - Math.min(...fresh.map((p) => p.x));
		expect(spread(fan)).toBeGreaterThan(spread(tail) + 0.8);
		expect(fan.wide).toBeGreaterThan(tail.wide * 1.3);
		expect(fan.most).toBeLessThanOrEqual(DUST_TRAILS.puffs.desktop.cyclone);
	});

	it('lies on sand and bare concrete alone: none on grass, a street, or over the ground', () => {
		const town = townLayout(5, false);
		const at = (x: number, z: number, y = 0) => dustGround(town, { x, y, z });
		expect(at(0, 40)).toBe(0);
		expect(at(100, RINGS.green[0])).toBe(0);
		expect(at(-RINGS.spine - RINGS.sand[0] - 20, 0)).toBe(1);
		expect(dustGround(OPEN, { x: 0, y: 0, z: RINGS.sand[0] - 15 })).toBeGreaterThan(0);
		expect(dustGround(OPEN, { x: SAND_X, y: 4, z: 0 })).toBe(0);
		const road = town.streets.find((s) => s.axis === 'x')!;
		expect(at(road.to - 1, road.at)).toBe(0);
		// Paved stretches count as onStreet; unpaved dirt stretches do not (#4394).
		expect(onStreet(town, { x: 0, y: 0, z: road.at })).toBe(true);
		expect(onStreet(town, { x: road.from + 1, y: 0, z: road.at })).toBe(false);
		expect(onStreet(town, { x: road.to - 1, y: 0, z: road.at })).toBe(false);
		const dirtSide = town.streets.find((s) => s.paved === null)!;
		expect(
			onStreet(
				town,
				dirtSide.axis === 'x'
					? { x: (dirtSide.from + dirtSide.to) / 2, y: 0, z: dirtSide.at }
					: { x: dirtSide.at, y: 0, z: (dirtSide.from + dirtSide.to) / 2 }
			)
		).toBe(false);
		// In the sand ring, a paved street suppresses dust while an unpaved dirt street does not.
		const pavedSandRoad = {
			land: [],
			streets: [{ axis: 'z' as const, at: SAND_X, width: 8, median: 0, from: -50, to: 50 }]
		};
		const dirtSandRoad = {
			land: [],
			streets: [
				{ axis: 'z' as const, at: SAND_X, width: 8, median: 0, from: -50, to: 50, paved: null }
			]
		};
		expect(dustGround(pavedSandRoad, { x: SAND_X, y: 0, z: 0 })).toBe(0);
		expect(dustGround(dirtSandRoad, { x: SAND_X, y: 0, z: 0 })).toBeGreaterThan(0);
		// Macross City has no land.
		expect(dustGround({ streets: [] }, { x: SAND_X, y: 0, z: 0 })).toBe(0);
		expect(ride(50, { x: 20, seconds: 2 }).puffs).toHaveLength(0);
	});

	it('is raised by an Invid chasing at the pace it has now, and most over the open sand (#3417)', () => {
		const by = (speed: number) => dustDrive('near', speed);
		expect(by(SCOUT.speed.chase)).toBeGreaterThan(0.15);
		expect(by(SCOUT.sand)).toBe(1);
		expect(by(SCOUT.speed.rounds)).toBeLessThan(by(SCOUT.speed.chase));
	});

	it('hangs over a far wave from the moment it sets out in the storm', () => {
		const { puffs } = ride(13, {
			x: STORM.blind,
			n: 5,
			invid: true,
			seconds: 0.1,
			eye: { x: 0, y: 2, z: 0 }
		});
		expect(puffs.length).toBeGreaterThanOrEqual(5);
		// Over twice as tall already as an Invid (2.5 m), behind it, and thick enough to see.
		for (const p of puffs.filter((q) => q.age > 0.3)) {
			expect(p.y + p.radius).toBeGreaterThan(5);
			expect(p.z).toBeLessThan(0);
			expect(p.alpha).toBeGreaterThan(0.1);
		}
	});

	it.each([false, true])(
		'keeps a full wave far off to a couple of puffs each (phone %s)',
		(low) => {
			const n = Math.max(...Array.from({ length: 40 }, (_, k) => invidCount(k)));
			const { puffs } = ride(13, { n, invid: true, lowPower: low, eye: { x: 0, y: 2, z: 0 } });
			expect(puffs.length).toBeGreaterThanOrEqual(n);
			expect(puffs.length).toBeLessThanOrEqual(2 * n);
			// Each still its own trail to count.
			const seen = new Set(puffs.map((p) => Math.round((p.x - SAND_X) / 9)));
			expect(seen.size).toBeGreaterThanOrEqual(n - 2);
		}
	);

	it.each([false, true])('never passes its pool, fewer on a phone (phone %s)', (low) => {
		const { most } = ride(55, { lowPower: low, seconds: 8 });
		const cap = DUST_TRAILS.puffs[low ? 'lowPower' : 'desktop'].cyclone;
		expect(most).toBeLessThanOrEqual(cap);
		expect(most).toBeGreaterThan(cap * 0.8);
		expect(dustTrailPuffs(true)).toBeLessThan(dustTrailPuffs(false) / 2);
	});

	it('covers little of a phone’s screen looking back down the whole tail, before any limit', () => {
		const { trails, front } = ride(55, { lowPower: true });
		const eye = { x: SAND_X + 1.9, y: 2.4, z: front + 5.6 };
		const look = { x: -0.1, y: -0.12, z: -0.99 };
		const view = { at: eye, look, fov: 0.8, aspect: 19.5 / 9 };
		expect(overdraw(trails.system, 5, view)).toBeLessThan(1.5);
	});

	// The clock stands still on a frame with no 60 Hz step in it, while what is drawn moves on.
	it.each([60, 75, 90, 120, 144, 240])('raises as much on a %i Hz screen', (hz) => {
		for (const lowPower of [false, true])
			for (const cyclone of [true, false]) {
				const trails = createDustTrails(OPEN, { lowPower, rnd: seeded(7) });
				const speed = cyclone ? 50 : 13;
				const eye = cyclone ? EYE : { x: 0, y: 2, z: 0 };
				let was = 0;
				for (let k = 1; k <= 6 * hz; k++) {
					const now = Math.floor((k / hz) * 60 + 1e-6) / 60;
					const at = { x: SAND_X, y: 0, z: (speed * k) / hz };
					const source = { id: 1, at, speed, ...(cyclone ? { cyclone: true as const } : {}) };
					trails.step(now, now - was, [source], eye);
					was = now;
				}
				const cap = DUST_TRAILS.puffs[lowPower ? 'lowPower' : 'desktop'].cyclone;
				expect(trails.system.liveCount).toBeGreaterThanOrEqual(cyclone ? cap * 0.8 : 1);
			}
	});

	it('draws no tail across a leap from one place to another', () => {
		const trails = createDustTrails(OPEN, { lowPower: false, rnd: seeded(1) });
		const go = (t: number, z: number) =>
			trails.step(t, 0.25, [{ id: 1, at: { x: SAND_X, y: 0, z }, speed: 50, cyclone: true }], EYE);
		go(0.25, 0);
		trails.reset();
		go(0.5, 12);
		go(0.75, 512);
		const s = trails.system;
		for (let i = 0; i < s.liveCount; i++) {
			const p = sample(s, s.live[i]!, 0.75, newSprite());
			expect(p.z < 20 || p.z > 505, `${p.z}`).toBe(true);
		}
	});

	it('thins only what lies between the eye and an Invid near by', () => {
		const eye = { x: 0, y: 2, z: 0 };
		const foe = { x: 0, y: 1.25, z: 50 };
		const puff = (x: number, z: number) => ({ x, y: 1.5, z, radius: 2 });
		expect(dustClear(puff(0, 25), eye, [foe])).toBeCloseTo(DUST_TRAILS.clear.keep);
		expect(dustClear(puff(9, 25), eye, [foe])).toBe(1);
		expect(dustClear(puff(0, 60), eye, [foe])).toBe(1);
		expect(dustClear(puff(0, 25), eye, [{ ...foe, z: 400 }])).toBe(1);
		expect(dustClear(puff(0, 25), eye, [])).toBe(1);
	});

	it('never raises a flame or a soot-dark puff, and is on unless switched off', () => {
		for (const kind of ['cyclone', 'land', 'near', 'far'] as const) {
			const s = dustSpec(kind, 1);
			expect(s.flame).toBe(false);
			expect(Math.max(...s.tone)).toBeLessThan(0.3);
			if (kind !== 'land') expect(dustDrive(kind === 'cyclone' ? kind : 'near', 5.5)).toBe(0);
		}
		expect(['', '?dusttrails=off', '?dusttrails=on'].map(pickDustTrails)).toEqual([
			true,
			false,
			true
		]);
	});

	it('raises one small low puff where a knee drags (#4085), from the same pool', () => {
		const trails = createDustTrails(OPEN, { lowPower: true, rnd: seeded(4085) });
		trails.scuff(1, { x: SAND_X, y: 0, z: 0 });
		expect(trails.system.liveCount).toBe(1);
		const puff = sample(trails.system, trails.system.live[0]!, 1.2, newSprite());
		expect(puff.radius).toBeLessThan(0.6);
		expect(puff.y).toBeLessThan(0.6);
		for (let i = 0; i < 200; i++) trails.scuff(1, { x: SAND_X, y: 0, z: 0 });
		expect(trails.system.liveCount).toBe(DUST_TRAILS.puffs.lowPower.cyclone);
	});

	it('kicks up a small short-lived landing puff at the feet on any surface (#3695)', () => {
		const town = townLayout(5, false);
		const road = town.streets.find((s) => s.axis === 'x')!;
		const streetSpot = { x: (road.from + road.to) / 2, y: 0, z: road.at };
		const hop = createDustTrails(town, { lowPower: false, rnd: seeded(3695) });
		hop.burst(1, streetSpot, 0.25);
		expect(hop.busy).toBe(true);
		const hopCount = hop.system.liveCount;
		expect(hopCount).toBeGreaterThanOrEqual(DUST_TRAILS.land.desktop[0]);
		const hopSprites = Array.from({ length: hopCount }, (_, i) => ({
			...sample(hop.system, hop.system.live[i]!, 1.15, newSprite())
		}));
		// Stays small and low around the boots (not a Battloid-sized cloud).
		for (const p of hopSprites) {
			expect(p.radius).toBeLessThan(1.2);
			expect(p.y).toBeLessThan(1.2);
			expect(Math.hypot(p.x - streetSpot.x, p.z - streetSpot.z)).toBeLessThan(1.2);
		}
		// Dissipates cleanly within a second.
		hop.step(2.2, 1.2, [], EYE);
		expect(hop.busy).toBe(false);

		// A full hard landing raises at least as many, slightly wider puffs.
		const full = createDustTrails(town, { lowPower: false, rnd: seeded(3695) });
		full.burst(1, streetSpot, 1);
		expect(full.system.liveCount).toBeGreaterThanOrEqual(hopCount);
		const fullRadius = mean(
			Array.from(
				{ length: full.system.liveCount },
				(_, i) => sample(full.system, full.system.live[i]!, 1.2, newSprite()).radius
			)
		);
		expect(fullRadius).toBeGreaterThan(mean(hopSprites.map((p) => p.radius)));
	});
});
