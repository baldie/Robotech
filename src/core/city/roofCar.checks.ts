// What roofCar.test.ts and roofCar.sweep.test.ts share (#2713).
import type { CityLayout } from './layout';
import { cityLayout } from './simCity';

export const SEEDS = [1, 2, 5];
export const layouts = SEEDS.map((seed) => cityLayout('?biome=city', seed));
export const garageOf = (layout: CityLayout) =>
	layout.buildings.find((b) => b.prefab?.id === 'parking_garage')!.prefab!;

/** Just the garage, for the model's draw across many seeds without building a city each time. */
export const bare = (seed: number, yaw = Math.PI): CityLayout =>
	({
		seed,
		buildings: [{ prefab: { id: 'parking_garage', x: 100, y: 0.15, z: -40, yaw } }]
	}) as unknown as CityLayout;
