/**
 * The Earth town, step 1 (#2889). STUB: the shape the tests are written
 * against, with nothing laid in it yet.
 */
import type { CityLayout } from '../city/layout';
import type { SpawnPose } from '../sdf1';
import type { Locale } from '../world/locale';

export const EARTH_TOWN: Locale = {
	ground: { x0: -600, x1: 600, z0: -600, z1: 600 },
	wallBands: [],
	esplanade: 0,
	windowDepth: 0,
	sky: 200,
	castTop: 30,
	shell: false
};

export const TOWN = { houses: 25, gap: 8, main: 8, side: 6, mainReach: 190 } as const;

export function townLayout(seed: number): CityLayout {
	return {
		seed,
		streets: [],
		buildings: [],
		open: [],
		props: [],
		bridges: [],
		signs: [],
		windowWall: { x: 0, sill: 0, columns: [], rows: [] },
		highway: null,
		gantries: [],
		awnings: [],
		locale: EARTH_TOWN
	};
}

export function townSpawn(search = ''): SpawnPose {
	void search;
	return { position: { x: 0, y: 0, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } };
}
