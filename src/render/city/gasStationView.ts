// The Earth town's whole gas stations (#4019), drawn. Stub.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import type { Vec3 } from '../../core/math';
import type { CityLook } from './looks';

export interface GasStationView {
	readonly meshes: readonly Mesh[];
	frame(eye: Vec3): void;
	fell(id: number): void;
	move(id: number, dx: number, dy: number, dz: number): void;
	settle(id: number): void;
	reset(): void;
	dispose(): void;
}
export const createGasStationView = (
	_scene: Scene,
	_layout: CityLayout,
	_look: CityLook
): GasStationView | null => null;
