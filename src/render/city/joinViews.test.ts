import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import type { Run, RunRules } from '../../core/run';
import { loadCityBiome, type CityBiome } from './biome';
import { askCityViews } from './joinViews';
import { wireCityMarks } from './marks.wire';

/**
 * A join asks for what the world's run will draw while it still waits for the
 * city (#3221). The frame must then find it all made: anything left would be
 * built with the player already in the world, behind the black.
 */
describe("a joined city's views, asked for before the world is entered (#3221)", () => {
	const eye = { x: 0, y: 40, z: 0 };
	let scene: Scene;
	let city: CityBiome;
	beforeAll(() => {
		scene = new Scene(new NullEngine());
		city = loadCityBiome(scene, '?cityseed=3', { lowPower: false, graze: defaultGrazeTuning });
	});
	afterAll(() => scene.dispose());
	/** The meshes `work` adds to the scene. */
	const added = (work: () => unknown) => {
		const before = new Set(scene.meshes);
		work();
		return scene.meshes.filter((m) => !before.has(m)).map((m) => m.name);
	};

	it('makes them all, and leaves the frame nothing to build', () => {
		expect(added(() => askCityViews(city, eye)).length).toBeGreaterThan(0);
		const late = added(() => {
			city.depots.view();
			city.cassette.view();
			city.cassette.boardView();
			city.spacy?.view().frame(null, eye);
			city.supplies.view();
			city.loot.beams();
		});
		expect(late).toEqual([]);
	});

	it('has every window doll placed', () => {
		expect(city.foot?.protoculture?.warmWindows(0)).toBe(true);
	});

	it("makes the marks' kits once, for the frame to use", async () => {
		const marks = wireCityMarks({
			scene,
			search: '',
			city: () => city,
			run: () => ({ mode: null }) as unknown as Run,
			rules: () => ({}) as RunRules,
			inSpace: () => false,
			jets: () => {},
			ruins: () => null,
			muzzle: () => null
		});
		const before = scene.meshes.length;
		await marks.ask(city);
		const asked = scene.meshes.length;
		expect(asked).toBeGreaterThan(before);
		marks.scorchFrame(true, 16);
		marks.wreckScorchFrame(true);
		marks.holesFrame(true, 16);
		marks.cracksFrame(true, 16);
		await marks.ask(city);
		expect(scene.meshes.length).toBe(asked);
	});
});
