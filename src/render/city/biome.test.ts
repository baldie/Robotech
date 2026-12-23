// A sample of what `loadCityBiome` makes; biome.sweep.test.ts has the rest (#2713).
import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { cityProxies } from '../../core/city/biome';
import { dressCity } from '../../core/city/dressing';
import { evacuate } from '../../core/city/evacuation';
import { cityLayout } from '../../core/city/simCity';
import { TOWER_IDS } from '../../core/city/kits';
import { ALL_STAND } from '../../core/city/ruin';
import { NO_TEARS } from '../../core/city/reliefRuin';
import { buildSpaceRules, cityRulesData, spaceRulesData } from '../../core/net/rules';
import { loadCityBiome } from './biome';
import { layoutUntouched } from './biome.checks';

// Every test loads city 3, and the layout takes a second or more to make: make it
// once (#472). The last test holds that nothing a load does changes the shared one.
vi.mock('../../core/city/levels', async (importOriginal) =>
	(await import('./biome.checks')).madeOnce(
		await importOriginal<typeof import('../../core/city/levels')>()
	)
);

describe('loadCityBiome', () => {
	it('hands back the boxes it collides with, for the graze debug overlay', () => {
		const scene = new Scene(new NullEngine());
		const city = loadCityBiome(scene, '?cityseed=3', { lowPower: true, graze: defaultGrazeTuning });
		expect(city.seed).toBe(3);
		// The expected layout is the render path's own, so it cannot catch a city that lost its
		// contents: assert the UN Spacy hangar (#1258), a depot (#446), a landmark tower (#1294) and
		// an enterable prefab (#1381) stand in it, then that the proxies are those of this layout.
		const layout = cityLayout('?cityseed=3', 3);
		expect(layout.spacyHangars?.[0]).toBeTruthy();
		expect(layout.buildings.some((b) => b.depot)).toBe(true);
		const towers: readonly string[] = TOWER_IDS;
		expect(layout.buildings.some((b) => b.prefab && towers.includes(b.prefab.id))).toBe(true);
		expect(layout.buildings.some((b) => b.prefab?.open)).toBe(true);
		// The jam cars of the evacuation (#376) are boxes too.
		const jam = evacuate(layout, { lowPower: true }, dressCity(layout, { lowPower: true })).cars;
		expect(city.proxies).toEqual(cityProxies(layout, jam));
		// No inside is built unless asked for (#217).
		expect(city.interior).toBeNull();
	});

	it('steps the very buildings its foot world stands on, whatever query the rules come with (#2425)', () => {
		const scene = new Scene(new NullEngine());
		// A joined world's city is built with the join's query, its rules with the page's own.
		const city = loadCityBiome(scene, '?cityseed=3&joined=1', {
			lowPower: true,
			graze: defaultGrazeTuning
		});
		const data = cityRulesData('?cityseed=3', { seed: 3, lowPower: true, arrival: false });
		const rules = city.rules(data, null, buildSpaceRules(spaceRulesData('?cityseed=3'), null));
		const id = city.layout.buildings.findIndex((b) => !b.depot);
		const fell = { hp: 0, level: 4, rumbleAt: 0, fallAt: 4, settled: true as const, hits: [] };
		const insides = city.foot!.world.interiors;
		rules.ruins!.stand(
			{ buildings: { ...ALL_STAND, hurt: { [id]: fell } }, tears: NO_TEARS, thrown: [] },
			60_000
		);
		expect(insides.isClosed(id)).toBe(true);
		rules.ruins!.stand(undefined, 0);
		expect(insides.isClosed(id)).toBe(false);
	});

	it('changes no layout: the city 3 every test shares is still as made', layoutUntouched);
});
