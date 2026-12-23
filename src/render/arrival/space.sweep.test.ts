// The slower cases of space.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { CeilingBreach } from '../../core/arrival/arrival';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { pickHole } from '../../core/waves/raid';
import { breachCut, loadArrivalCity } from './index';

describe('the newest raid hole is always cut, however many the run has (#2559)', () => {
	it('keeps the newest hole in the hold’s cut at eight holes and beyond', () => {
		const scene = new Scene(new NullEngine());
		const city = loadArrivalCity(scene, '?cityseed=3', {
			lowPower: false,
			graze: defaultGrazeTuning
		});
		city.show(true);
		const holes: CeilingBreach[] = [];
		for (let wave = 1; wave <= 11; wave++) {
			holes.push(pickHole(city.hall, city.breach, holes, 4, wave));
			city.holes(
				holes,
				holes.map(() => false),
				0
			);
			if (holes.length < 7) continue; // eight cuts with the doors: the ninth is the first dropped
			const material = scene.meshes.find((m) => m.name === 'City hold')!.material as unknown;
			const centres = (material as unknown as { _vectors4Arrays: Record<string, number[]> })
				._vectors4Arrays.holes!;
			const newest = breachCut(holes[holes.length - 1]!, false).centre;
			const found = Array.from({ length: centres.length / 4 }, (_, i) => i).some(
				(i) =>
					Math.abs(centres[i * 4]! - newest.x) < 1e-6 &&
					Math.abs(centres[i * 4 + 2]! - newest.z) < 1e-6
			);
			expect(found, `${holes.length} holes: the newest is cut`).toBe(true);
		}
		scene.dispose();
	});
});
