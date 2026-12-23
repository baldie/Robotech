import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { Material } from '@babylonjs/core/Materials/material';
import { Scene } from '@babylonjs/core/scene';
import { cityLayout, CITY } from '../../core/city/layout';
import { wallBreach } from '../../core/arrival/wall';
import { ceilingBreach } from '../../core/arrival/ceiling';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { pickHole } from '../../core/waves/raid';
import { isCityHazed } from '../city/hazePlugin';
import { coloured, loadArrivalCity, raidHole, wallDoors } from './index';
import { holeGeometry } from './hole';
import { spaceDiorama } from './space';

/**
 * What in the hold may stand out of the city's haze (#1134), and why. A new
 * material drawn in the hold that is not hazed and not here fails the test.
 */
const UNHAZED: Readonly<Record<string, string>> = {
	'City window glass': 'a faint tint over the city behind it, which is hazed already',
	'Tram glass': 'a faint tint over the train, which is hazed already',
	'City beacons': 'lamps, meant to stay bright at any distance',
	'City light shafts': 'additive pale light that is the haze made visible, standard since #2338',
	'wounded smoke': 'the fighter’s own damage trail, always close to the eye',
	'City shadow': 'shadow-map depth, never drawn as colour',
	'Air rush':
		'a raid’s streaks and paper, bright against the hole: the look David saw and kept (#2583, #2669)',
	'Last-leg soot': 'wall decals that fade out over the haze’s range themselves (#1710, hazeRange)'
};

const exempt = (m: Material) => Object.keys(UNHAZED).some((name) => m.name.startsWith(name));

describe('everything drawn in the hold takes the city’s haze (#1134)', () => {
	let scene: Scene;
	beforeAll(() => {
		scene = new Scene(new NullEngine());
		const city = loadArrivalCity(scene, '?cityseed=3', {
			lowPower: false,
			graze: defaultGrazeTuning
		});
		city.show(true);
		// A raid's holes on the hold's walls, one shut behind its shutter.
		const holes = [1, 2, 3].map((seed) => pickHole(city.hall, city.breach, [], seed, 1));
		city.holes(holes, [true, false, true], 0);
		city.holes(holes, [true, false, true], 5000);
	});
	afterAll(() => scene.dispose());

	it('the city, the way in, the doors, the raid holes and the space through them', () => {
		const loose = scene.materials.filter((m) => !isCityHazed(m) && !exempt(m)).map((m) => m.name);
		expect(loose).toEqual([]);
		// The raid holes were built, so the check reached them.
		const names = scene.materials.map((m) => m.name);
		for (const n of ['Raid hole 0', 'Raid hole space 2', 'Raid shutter leaf 1', 'Wall door space'])
			expect(names).toContain(n);
	});

	it('names no exception it does not need', () => {
		for (const name of Object.keys(UNHAZED))
			expect(
				scene.materials.some((m) => m.name.startsWith(name)),
				name
			).toBe(true);
	});
});

describe('each piece the arrival draws, built on its own (#1134)', () => {
	it('hazes the ceiling’s hole, the wall doors, a raid hole and space', () => {
		const scene = new Scene(new NullEngine());
		const layout = cityLayout(7);
		const wall = wallBreach(layout);
		coloured(scene, 'Ceiling breach', holeGeometry(ceilingBreach(layout)), 'breachWound');
		wallDoors(scene, wall).show(true);
		raidHole(scene, pickHole(CITY, wall, [], 1, 1), 0).step(false, 5000);
		spaceDiorama(scene, 'Space', wall, false);
		expect(scene.materials.length).toBeGreaterThan(6);
		for (const m of scene.materials) expect(isCityHazed(m), m.name).toBe(true);
		scene.dispose();
	});
});
