// The city biome's one entry point (#216): main.ts imports this module only for
// `?biome=city`, so its code (layout, collision, geometry, shaders) is a
// separate chunk the space boot never downloads.
import type { Scene } from '@babylonjs/core/scene';
import type { Graze, GrazeTuning } from '../../core/collision/graze';
import { cityProxies, citySpawn, createCityGraze } from '../../core/city/biome';
import type { Box } from '../../core/collision/proxy';
import { cityLayout } from '../../core/city/layout';
import { pickCitySeed } from '../../core/city/pick';
import type { SpawnPose } from '../../core/sdf1';
import { createCity, type CityView } from './index';
import { pickCityLook } from './looks';

export interface CityBiome {
	readonly seed: number;
	readonly spawn: SpawnPose;
	/** The hull graze, against the city's buildings, walkways and hold. */
	readonly graze: Graze;
	/** The boxes it grazes, for the debug overlay (render/graze). */
	readonly proxies: readonly Box[];
	readonly view: CityView;
}

export function loadCityBiome(
	scene: Scene,
	search: string,
	{ lowPower, graze }: { lowPower: boolean; graze: GrazeTuning }
): CityBiome {
	// A new city every visit unless `?cityseed=` pins one.
	const seed = pickCitySeed(search, () => Math.floor(Math.random() * 1e6));
	const layout = cityLayout(seed);
	const view = createCity(scene, layout, { lowPower, look: pickCityLook(search) });
	console.info(
		`Macross City, seed ${seed}: ${layout.buildings.length} buildings, ${Math.round(view.stats.triangles / 1000)}k triangles in ${view.stats.meshes} meshes`
	);
	return {
		seed,
		spawn: citySpawn(layout, search),
		graze: createCityGraze(layout, graze),
		proxies: cityProxies(layout),
		view
	};
}
