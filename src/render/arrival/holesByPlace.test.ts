/**
 * A raid's holes are kept by where they are, not by which object says so
 * (#2431): a view copied over a pipe is new objects every snapshot, and a hole
 * torn anew each time would jump its shutter back open.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { wallBreach } from '../../core/arrival/wall';
import { CITY } from '../../core/city/layout';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { pickHole } from '../../core/waves/raid';
import { loadArrivalCity, type ArrivalCity } from './index';

let scene: Scene;
let city: ArrivalCity;
beforeAll(() => {
	const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
	vi.stubGlobal(
		'OffscreenCanvas',
		class {
			getContext() {
				return ctx;
			}
		}
	);
	scene = new Scene(new NullEngine());
	city = loadArrivalCity(scene, '?cityseed=3', { lowPower: false, graze: defaultGrazeTuning });
	city.show(true);
}, 60_000);
afterAll(() => {
	scene.dispose();
	vi.unstubAllGlobals();
});

const torn = () => scene.meshes.filter((m) => m.name.startsWith('Raid ')).map((m) => m.uniqueId);

it('a copied list keeps the holes torn; another hole is torn anew', () => {
	const doors = wallBreach(city.city.layout);
	const a = pickHole(CITY, doors, [], 1, 1);
	const b = pickHole(CITY, doors, [a], 2, 2);
	city.holes([a, b], [true, true], 16);
	const first = torn();
	expect(first.length).toBeGreaterThan(0);
	city.holes(structuredClone([a, b]), [true, true], 16);
	expect(torn()).toEqual(first);
	city.holes(structuredClone([b]), [true], 16);
	expect(torn().length).toBeLessThan(first.length);
	expect(torn()).not.toEqual(first.slice(0, torn().length));
	city.holes([], [], 16);
	expect(torn()).toEqual([]);
});
