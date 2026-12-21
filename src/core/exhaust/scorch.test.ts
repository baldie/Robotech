import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { FOOT_IDLE } from '../guardian/guardian';
import {
	castSurface,
	clearScorch,
	COOL_SECONDS,
	createScorchPool,
	deposit,
	HOLD_SECONDS,
	jetHeat,
	jetReach,
	jetScorch,
	LIFE_SECONDS,
	liveScorches,
	MIN_HEAT,
	pickScorch,
	SCORCH_STRIDE,
	scorchJets,
	scorchLook,
	scorchSurfaces,
	SIZE_MAX,
	transformBurst,
	writeScorches,
	type Jet
} from './scorch';

/** A street (top at y = 0) and a building whose west wall stands at x = 50. */
const street = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });
const building = box({ x: 60, y: 20, z: 0 }, { x: 10, y: 20, z: 10 });
const surfaces = scorchSurfaces([street, building]);

const jet = (over: Partial<Jet>): Jet => ({
	origin: { x: 0, y: 8, z: 0 },
	direction: { x: 0, y: -1, z: 0 },
	length: 6,
	heat: 1,
	burst: 0,
	...over
});

describe('castSurface', () => {
	it('finds the street under a downward ray, facing up', () => {
		const hit = castSurface(surfaces, { x: 0, y: 8, z: 0 }, { x: 0, y: -1, z: 0 }, 50)!;
		expect(hit.distance).toBeCloseTo(8);
		expect(hit.point.y).toBeCloseTo(0);
		expect(hit.normal).toEqual({ x: 0, y: 1, z: 0 });
	});

	it('finds a wall side on, facing the ray', () => {
		const hit = castSurface(surfaces, { x: 40, y: 10, z: 0 }, { x: 1, y: 0, z: 0 }, 50)!;
		expect(hit.distance).toBeCloseTo(10);
		expect(hit.normal.x).toBeCloseTo(-1);
	});

	it('finds the nearer of two surfaces', () => {
		const d = { x: Math.SQRT1_2, y: -Math.SQRT1_2, z: 0 };
		const hit = castSurface(surfaces, { x: 45, y: 10, z: 0 }, d, 100)!;
		// The wall at x = 50 is 5 m across; the street 10 m down: the wall first.
		expect(hit.point.x).toBeCloseTo(50);
		expect(hit.normal.x).toBeCloseTo(-1);
	});

	it('misses beyond its reach, and ignores the box it starts inside', () => {
		expect(castSurface(surfaces, { x: 0, y: 8, z: 0 }, { x: 0, y: -1, z: 0 }, 5)).toBeNull();
		const inside = castSurface(surfaces, { x: 60, y: 10, z: 0 }, { x: 0, y: 1, z: 0 }, 100);
		expect(inside).toBeNull();
	});

	it('reads a turned box', () => {
		const yaw = Math.PI / 4;
		const turned = box(
			{ x: 0, y: 5, z: 0 },
			{ x: 5, y: 5, z: 5 },
			{ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }
		);
		const hit = castSurface(
			scorchSurfaces([turned]),
			{ x: 0, y: 30, z: 0 },
			{ x: 0, y: -1, z: 0 },
			50
		)!;
		expect(hit.point.y).toBeCloseTo(10);
		expect(hit.normal.y).toBeCloseTo(1);
	});
});

describe('jetHeat', () => {
	it('scorches with the afterburner, never with the throttle alone', () => {
		expect(jetHeat(0.75, 'main')).toBeLessThan(MIN_HEAT);
		expect(jetHeat(0.75, 'boost')).toBeLessThan(MIN_HEAT);
		expect(jetHeat(1, 'main')).toBeGreaterThan(0.9);
		expect(jetHeat(1, 'vernier')).toBe(0);
	});

	it("leaves the Guardian's walk cool and its boost hot", () => {
		expect(jetHeat(FOOT_IDLE, 'foot')).toBeLessThan(MIN_HEAT);
		expect(jetHeat(1, 'foot')).toBe(1);
	});

	it("lets the transform's burst heat the feet whatever their thrust", () => {
		expect(jetHeat(0, 'foot', 0.9)).toBeCloseTo(0.9);
		expect(jetHeat(0, 'main', 0.9)).toBe(0);
	});
});

describe('transformBurst', () => {
	it('kicks as the legs come down into Guardian, then stops', () => {
		expect(transformBurst('guardian', 0)).toBe(0);
		expect(transformBurst('guardian', 0.5)).toBe(0);
		expect(transformBurst('guardian', 0.85)).toBe(0);
		expect(transformBurst('guardian', 0.95)).toBe(1);
		expect(transformBurst('guardian', 1)).toBe(0);
	});

	it('never kicks on the way back to Fighter', () => {
		for (const p of [0.5, 0.8, 0.92, 0.99]) expect(transformBurst('fighter', p)).toBe(0);
	});

	it('reaches further in the burst', () => {
		expect(jetReach(jet({ burst: 1 }))).toBeGreaterThan(jetReach(jet({ burst: 0 })));
	});
});

describe('jetScorch', () => {
	it('scorches the street under a Guardian hovering on boost', () => {
		const s = jetScorch(surfaces, jet({}))!;
		expect(s.hit.point.y).toBeCloseTo(0);
		expect(s.strength).toBeGreaterThan(0.5);
		expect(s.stretch).toBe(1);
	});

	it('leaves nothing from a jet too cool, or too far off the street', () => {
		expect(jetScorch(surfaces, jet({ heat: MIN_HEAT - 0.01 }))).toBeNull();
		expect(jetScorch(surfaces, jet({ origin: { x: 0, y: 300, z: 0 } }))).toBeNull();
	});

	it('marks the street behind a low pass with a streak stretched along it', () => {
		// A level fighter 4 m up, its plume straight aft (-z): the jet's spread reaches the street.
		const s = jetScorch(
			surfaces,
			jet({ origin: { x: 0, y: 4, z: 0 }, direction: { x: 0, y: 0, z: -1 } })
		)!;
		expect(s).not.toBeNull();
		expect(s.hit.normal.y).toBeCloseTo(1);
		expect(s.hit.point.z).toBeLessThan(0);
		expect(s.stretch).toBeGreaterThan(1.5);
		expect(Math.abs(s.along.z)).toBeCloseTo(1);
	});

	it('a nearer surface burns darker than a farther one', () => {
		const near = jetScorch(surfaces, jet({ origin: { x: 0, y: 3, z: 0 } }))!;
		const far = jetScorch(surfaces, jet({ origin: { x: 0, y: 12, z: 0 } }))!;
		expect(near.strength).toBeGreaterThan(far.strength);
		expect(far.size).toBeGreaterThan(near.size);
		expect(far.size).toBeLessThanOrEqual(SIZE_MAX);
	});
});

describe('the pool', () => {
	it('feeds one mark while a jet keeps playing on one spot', () => {
		const pool = createScorchPool(8);
		for (let i = 0; i < 120; i++) scorchJets(pool, surfaces, [jet({})], i / 60);
		expect(liveScorches(pool, 2)).toBe(1);
		// Fed to the last: still fresh.
		expect(pool.marks[0]!.born).toBeCloseTo(119 / 60);
	});

	it('lays a line of marks along a streak', () => {
		const pool = createScorchPool(64);
		for (let i = 0; i < 30; i++) {
			scorchJets(
				pool,
				surfaces,
				[jet({ origin: { x: 0, y: 4, z: i * 5 }, direction: { x: 0, y: 0, z: -1 } })],
				i / 60
			);
		}
		expect(liveScorches(pool, 1)).toBeGreaterThan(10);
	});

	it('never keeps more than its cap, and reuses the oldest first', () => {
		const pool = createScorchPool(4);
		for (let i = 0; i < 10; i++) {
			scorchJets(pool, surfaces, [jet({ origin: { x: i * 40, y: 6, z: 100 } })], i);
		}
		expect(pool.marks.length).toBe(4);
		const xs = pool.marks.map((m) => Math.round(m.x)).sort((a, b) => a - b);
		expect(xs).toEqual([240, 280, 320, 360]);
	});

	it('takes a faded slot before an older live one', () => {
		const pool = createScorchPool(2);
		scorchJets(pool, surfaces, [jet({ origin: { x: 0, y: 6, z: 100 } })], 0);
		scorchJets(pool, surfaces, [jet({ origin: { x: 40, y: 6, z: 100 } })], LIFE_SECONDS - 1);
		// The first has faded by now; the second is still there.
		scorchJets(pool, surfaces, [jet({ origin: { x: 80, y: 6, z: 100 } })], LIFE_SECONDS + 1);
		expect(pool.marks.map((m) => Math.round(m.x)).sort((a, b) => a - b)).toEqual([40, 80]);
	});

	it('forgets its marks once they have faded, and on a clear', () => {
		const pool = createScorchPool(8);
		scorchJets(pool, surfaces, [jet({})], 0);
		expect(liveScorches(pool, LIFE_SECONDS - 0.1)).toBe(1);
		expect(liveScorches(pool, LIFE_SECONDS)).toBe(0);
		clearScorch(pool);
		expect(pool.marks.length).toBe(0);
	});

	it('writes only the live marks for the renderer', () => {
		const pool = createScorchPool(8);
		scorchJets(pool, surfaces, [jet({})], 0);
		scorchJets(pool, surfaces, [jet({ origin: { x: 40, y: 6, z: 100 } })], 20);
		const out = new Float32Array(8 * SCORCH_STRIDE);
		expect(writeScorches(pool, 30, out)).toBe(2);
		expect(writeScorches(pool, LIFE_SECONDS + 1, out)).toBe(1);
		// Normal, then birth and strength.
		expect(out[9]).toBeCloseTo(1);
		expect(out[12]).toBe(20);
		expect(out[13]).toBeGreaterThan(0);
	});

	it('lays the same marks every time', () => {
		const lay = () => {
			const pool = createScorchPool(8);
			scorchJets(pool, surfaces, [jet({}), jet({ origin: { x: 40, y: 6, z: 100 } })], 0);
			return pool.marks.map((m) => m.seed);
		};
		expect(lay()).toEqual(lay());
		const seeds = lay();
		expect(seeds[0]).not.toBe(seeds[1]);
	});

	it('deposit hands back the mark it laid or fed', () => {
		const pool = createScorchPool(2);
		const s = jetScorch(surfaces, jet({}))!;
		const a = deposit(pool, s, 0);
		expect(deposit(pool, s, 1)).toBe(a);
	});
});

describe('scorchLook', () => {
	it('is warm when fresh and cools to black', () => {
		expect(scorchLook(0).ember).toBe(1);
		expect(scorchLook(COOL_SECONDS / 2).ember).toBeGreaterThan(0);
		expect(scorchLook(COOL_SECONDS).ember).toBe(0);
	});

	it('holds full, then fades out', () => {
		expect(scorchLook(1).soot).toBe(1);
		expect(scorchLook(HOLD_SECONDS).soot).toBe(1);
		expect(scorchLook((HOLD_SECONDS + LIFE_SECONDS) / 2).soot).toBeGreaterThan(0);
		expect(scorchLook((HOLD_SECONDS + LIFE_SECONDS) / 2).soot).toBeLessThan(1);
		expect(scorchLook(LIFE_SECONDS).soot).toBe(0);
	});
});

describe('pickScorch', () => {
	it('is on unless the debug switch turns it off', () => {
		expect(pickScorch('')).toBe(true);
		expect(pickScorch('?scorch=off')).toBe(false);
		expect(pickScorch('?scorch=on')).toBe(true);
	});
});

describe('fitFace', () => {
	it('keeps a mark by a roof edge on the roof', () => {
		// A boosted Guardian over the building's roof (top y = 40), 1 m in from its west edge (x = 50).
		const s = jetScorch(surfaces, jet({ origin: { x: 51, y: 48, z: 0 } }))!;
		expect(s.hit.point.y).toBeCloseTo(40);
		expect(s.hit.point.x - s.size).toBeGreaterThanOrEqual(50 - 1e-9);
	});

	it('shrinks a mark to fit a small face', () => {
		const car = box({ x: 0, y: 0.75, z: 0 }, { x: 0.9, y: 0.75, z: 2.2 });
		const s = jetScorch(scorchSurfaces([car]), jet({ origin: { x: 0, y: 6, z: 0 } }))!;
		expect(s.size).toBeLessThanOrEqual(0.9 + 1e-9);
		expect(s.hit.point.y).toBeCloseTo(1.5);
	});

	it('leaves a mark in the open street as it was', () => {
		const s = jetScorch(surfaces, jet({}))!;
		expect(s.hit.point.x).toBe(0);
		expect(s.hit.point.z).toBe(0);
	});
});

describe('a box that has left the world (#2388)', () => {
	// A car's box on the street, 1.5 m tall: blown up, it is rubble, no roof.
	const car = box({ x: 0, y: 0.75, z: 0 }, { x: 1, y: 0.75, z: 2 });
	const down = jet({ origin: { x: 0, y: 6, z: 0 } });

	it('scorches the street, not the roof of a car that is gone', () => {
		let carGone = false;
		const both = scorchSurfaces([street, car], (i) => carGone && i === 1);
		expect(jetScorch(both, down)!.hit.point.y).toBeCloseTo(1.5, 1);
		carGone = true;
		expect(jetScorch(both, down)!.hit.point.y).toBeCloseTo(0, 5);
		expect(castSurface(both, { x: 0, y: 6, z: 0 }, { x: 0, y: -1, z: 0 }, 10)!.point.y).toBeCloseTo(
			0,
			5
		);
	});
});
