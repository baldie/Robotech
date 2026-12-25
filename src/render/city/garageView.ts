// The Earth town's garages (#2902): a stub.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Garage, Garages } from '../../core/earth/garage';
import type { Vec3 } from '../../core/math';
import type { CityLook } from './looks';

export interface GarageView {
	readonly meshes: readonly Mesh[];
	frame(garages: Garages | undefined, clock: number, eye: Vec3): void;
	dispose(): void;
}

/** Stub. */
export function createGarageView(
	_scene: Scene,
	_at: readonly Garage[],
	_look: CityLook
): GarageView | null {
	return null;
}
