// The Earth town's trucks (#2903), drawn: a typed stub.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Truck, Trucks } from '../../core/earth/trucks';
import type { Vec3 } from '../../core/math';
import type { CityLook } from './looks';

export interface TruckView {
	readonly meshes: readonly Mesh[];
	frame(trucks: Trucks | undefined, eye: Vec3): void;
	dispose(): void;
}

export function createTruckView(
	_scene: Scene,
	_at: readonly Truck[],
	_look: CityLook
): TruckView | null {
	return null;
}
