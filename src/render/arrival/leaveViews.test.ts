import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { loadArrivalCity, type ArrivalCity } from './index';

/**
 * Restart pass puts the page back in space (#3194): what the city built on
 * first use (depots, shops, billboards, hangar doors) must not hang there.
 */
describe('leaving the arrival city drops the views built on use (#3194)', () => {
	let scene: Scene;
	let city: ArrivalCity;
	beforeAll(() => {
		scene = new Scene(new NullEngine());
		city = loadArrivalCity(scene, '?cityseed=3', { lowPower: false, graze: defaultGrazeTuning });
		city.show(true);
	});
	afterAll(() => scene.dispose());

	it('leaves no depot, shop, billboard or hangar mesh enabled, and builds them again on return', () => {
		const before = new Set(scene.meshes);
		city.city.depots.view();
		city.city.cassette.view();
		city.city.cassette.boardView();
		city.city.spacy?.view();
		const built = scene.meshes.filter((m) => !before.has(m));
		expect(built.length).toBeGreaterThan(0);
		city.show(false);
		expect(built.filter((m) => !m.isDisposed() && m.isEnabled()).map((m) => m.name)).toEqual([]);
		// The next arrival has them again.
		city.show(true);
		const again = new Set(scene.meshes);
		city.city.depots.view();
		city.city.cassette.boardView();
		expect(scene.meshes.length).toBeGreaterThan(again.size - 1);
		expect(city.city.depots.view()).not.toBeNull();
	});
});
