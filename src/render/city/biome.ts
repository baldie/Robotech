// The city biome's one entry point (#216): main.ts imports this module only for
// `?biome=city`, so its code (layout, collision, geometry, shaders) is a
// separate chunk the space boot never downloads.
import type { Scene } from '@babylonjs/core/scene';
import type { Graze, GrazeTuning } from '../../core/collision/graze';
import { cityProxies, citySpawn, createCityGraze } from '../../core/city/biome';
import type { Box } from '../../core/collision/proxy';
import type { CityLayout } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import {
	pickCarPaint,
	pickCitySeed,
	pickCityShadows,
	pickFoot,
	pickOffices,
	pickPlatedHold,
	pickProtoculture,
	wantsInterior
} from '../../core/city/pick';
import type { ChaseView } from '../../core/camera/chase';
import type { SpawnPose } from '../../core/sdf1';
import { shellLayout } from '../../core/city/dressing';
import { createCity, type CityView } from './index';
import { createCityProps } from './props';
import { createShadowRig } from './shadowRig';
import type { InteriorDebug } from './interiorDebug';
import { CITY_LOOK } from './looks';
import { createFootWorld, type FootWorld } from '../../core/onfoot/world';
import { createProtoculture, type Protoculture } from '../../core/onfoot/protoculture';
import type { PilotTuning } from '../../core/onfoot/pilot';
import { createFootStage, type FootStage } from './footStage';

export interface CityBiome {
	readonly seed: number;
	/** The city as laid out, its levels (#297) included when they are on. */
	readonly layout: CityLayout;
	readonly spawn: SpawnPose;
	/** The hull graze, against the city's buildings, walkways and hold. */
	readonly graze: Graze;
	/** The boxes it grazes, for the debug overlay (render/graze). */
	readonly proxies: readonly Box[];
	readonly view: CityView;
	/**
	 * `?interior=<building>` or `?at=inside` (#217): one building's inside, built
	 * on demand, and a free camera in it. Null on every other visit.
	 */
	readonly interior: InteriorHandle | null;
	/**
	 * On foot (#222): what the pilot walks on and into, and what draws them
	 * (the pilot, the inside of the building at hand, the open door). Null
	 * unless Options > Experimental > On foot is on (`?foot=on`).
	 */
	readonly foot: {
		readonly world: FootWorld;
		/** Protoculture pickups (#361): null unless Options > Experimental > Protoculture is on too. */
		readonly protoculture: Protoculture | null;
		stage(tuning: PilotTuning): FootStage;
	} | null;
}

/**
 * The inside view while its code loads (its own chunk: a plain city visit never
 * downloads it). `view` is null until it is ready, and the chase seat carries on.
 */
export interface InteriorHandle {
	view(dtMs: number): ChaseView | null;
	/** The debug view once loaded, or null if the URL named no building. */
	readonly ready: Promise<InteriorDebug | null>;
	dispose(): void;
}

export function loadCityBiome(
	scene: Scene,
	search: string,
	{ lowPower, graze }: { lowPower: boolean; graze: GrazeTuning }
): CityBiome {
	// A new city every visit unless `?cityseed=` pins one.
	const seed = pickCitySeed(search, () => Math.floor(Math.random() * 1e6));
	const layout = macrossCity(seed);
	// The shell leaves out what David's prop kits draw (#318), and the kits load after it.
	const look = CITY_LOOK;
	const rig = pickCityShadows(search) ? createShadowRig(scene, layout, { lowPower, look }) : null;
	const shell = createCity(scene, shellLayout(layout), {
		lowPower,
		look,
		platedHold: pickPlatedHold(search)
	});
	const props = createCityProps(scene, layout, { lowPower, look, carPaint: pickCarPaint(search) });
	// The street's contact bands go round the props too; the kits themselves load after this returns.
	rig?.setPlacements(props.placements);
	const view: CityView = {
		...shell,
		meshes: [...shell.meshes, props.root, ...(rig?.meshes ?? [])]
	};
	console.info(
		`Macross City, seed ${seed}: ${layout.buildings.length} buildings, ${Math.round(view.stats.triangles / 1000)}k triangles in ${view.stats.meshes} meshes`
	);
	const proxies = cityProxies(layout);
	return {
		seed,
		layout,
		spawn: citySpawn(layout, search),
		graze: createCityGraze(layout, graze),
		proxies,
		view,
		interior: wantsInterior(search) ? interiorHandle(scene, search, layout) : null,
		foot: pickFoot(search) ? footKit(scene, layout, proxies, view, search) : null
	};
}

/** On foot's city (#222): built once the toggle is on, never otherwise. */
function footKit(
	scene: Scene,
	layout: CityLayout,
	proxies: readonly Box[],
	view: CityView,
	search: string
): NonNullable<CityBiome['foot']> {
	// Office interiors (#374) are furniture to run into as well as to see.
	const world = createFootWorld(layout, proxies, { offices: pickOffices(search) });
	const protoculture = pickProtoculture(search)
		? createProtoculture(world, { offices: pickOffices(search) })
		: null;
	return {
		world,
		protoculture,
		stage: (tuning) =>
			createFootStage(scene, world, view, CITY_LOOK, tuning, protoculture, pickOffices(search))
	};
}

function interiorHandle(scene: Scene, search: string, layout: CityLayout): InteriorHandle {
	let debug: InteriorDebug | null = null;
	let disposed = false;
	const ready = import('./interiorDebug').then(({ startInteriorFromSearch }) => {
		if (disposed) return null;
		debug = startInteriorFromSearch(scene, search, layout, CITY_LOOK);
		return debug;
	});
	return {
		ready,
		view: (dtMs) => debug?.view(dtMs) ?? null,
		dispose() {
			disposed = true;
			debug?.dispose();
			debug = null;
		}
	};
}
