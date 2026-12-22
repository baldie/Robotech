// Every cutscene's eye kept inside the hold (#1126): the clip itself, and a
// seeded sample of every cutscene's shots (cut.sweep.test.ts has every seed).
import { describe, expect, it } from 'vitest';
import { keepCutInHull } from './cut';
import { cityHold, cityVolume, HOLD_CLEARANCE, holdVolume } from './hull';
import { checkCutEyes, cutEyes } from './cut.checks';
import { shotView } from '../cassette/cassette';
import { CITY } from '../city/layout';
import { macrossCity } from '../city/levels';
import { rotateVector } from '../math';

const volume = holdVolume(cityHold());
const clear = HOLD_CLEARANCE.craft;
const unit = (v: { x: number; y: number; z: number }) => {
	const n = Math.hypot(v.x, v.y, v.z);
	return { x: v.x / n, y: v.y / n, z: v.z / n };
};

describe('a cut camera kept in the hold (#1126)', () => {
	it('leaves an eye already inside untouched', () => {
		const shot = shotView({ x: 0, y: 60, z: 0 }, { x: 100, y: 20, z: 0 });
		expect(keepCutInHull(shot, volume, clear)).toBe(shot);
	});

	it('brings an eye past a wall back inside, on its line to the same target', () => {
		const foe = { x: 0, y: 40, z: CITY.z1 - 30 };
		const shot = shotView({ x: 0, y: 60, z: CITY.z1 + 50 }, foe);
		expect(volume.depth(shot.eye)).toBeLessThan(0);
		const kept = keepCutInHull(shot, volume, clear);
		expect(volume.depth(kept.eye)).toBeGreaterThanOrEqual(clear - 1e-6);
		// Just inside, not thrown deep: pulled only as far as it must.
		expect(volume.depth(kept.eye)).toBeLessThan(clear + 0.01);
		expect(kept.target).toBe(shot.target);
		// On the line from the old eye to the target, aimed at it.
		const was = unit({
			x: shot.target.x - shot.eye.x,
			y: shot.target.y - shot.eye.y,
			z: shot.target.z - shot.eye.z
		});
		const now = unit({
			x: shot.target.x - kept.eye.x,
			y: shot.target.y - kept.eye.y,
			z: shot.target.z - kept.eye.z
		});
		expect(was.x * now.x + was.y * now.y + was.z * now.z).toBeGreaterThan(1 - 1e-9);
		const look = rotateVector(kept.boomOrientation, { x: 0, y: 0, z: 1 });
		expect(look.x * now.x + look.y * now.y + look.z * now.z).toBeGreaterThan(1 - 1e-6);
	});

	it('brings an eye over the girders down under them', () => {
		const shot = shotView({ x: 0, y: CITY.ceiling + 20, z: 0 }, { x: 300, y: 50, z: 0 });
		const kept = keepCutInHull(shot, volume, clear);
		expect(volume.depth(kept.eye)).toBeGreaterThanOrEqual(clear - 1e-6);
		expect(kept.target).toBe(shot.target);
	});

	it('pushes the eye off the face when its target is in the wall (the raid hole)', () => {
		const hole = { x: CITY.x0, y: 300, z: 0 };
		const shot = shotView({ x: CITY.x0 - 40, y: 280, z: 30 }, { ...hole, y: hole.y - 4 });
		const kept = keepCutInHull(shot, volume, clear);
		expect(volume.depth(kept.eye)).toBeGreaterThanOrEqual(clear - 1e-6);
		expect(kept.target).toBe(shot.target);
	});

	it('the sample really reaches past the hull before the clip (all three cutscenes)', () => {
		const layout = macrossCity(7);
		const city = cityVolume(layout);
		const eyes = cutEyes(layout, { every: 2, yaws: 8, runs: [1, 2, 3, 4, 5], stepMs: 200 });
		for (const kind of ['cassette', 'raid', 'destroid'] as const)
			expect(
				eyes.some((e) => e.kind === kind && city.depth(e.view.eye) < clear),
				`${kind} leaves the hull unclipped`
			).toBe(true);
	});
});

describe('every cutscene, every shot, inside the hold (#1126): a sample', () => {
	for (const [seed, tunnel] of [
		[7, false],
		[3, true]
	] as const)
		it(`city ${seed}${tunnel ? ' (tunnel)' : ''}`, () =>
			checkCutEyes(seed, tunnel, { every: 2, yaws: 8, runs: [1, 2, 3, 4, 5], stepMs: 200 }));
});
