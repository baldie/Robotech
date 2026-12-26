// The Earth town's Flowers of Life (#3227), drawn: types and stubs for the tests.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Flowers, Patch } from '../../core/earth/flowers';
import type { Vec3 } from '../../core/math';
import type { BloomState } from './flowerShape';
import type { CityLook } from './looks';

export interface PatchLook extends BloomState {
	readonly spread: number;
	readonly pod: number;
	readonly light: readonly [number, number];
}

export const patchLook: (
	flowers: Flowers | undefined,
	k: number,
	clock: number,
	pull: number
) => PatchLook = () => ({ open: 0, dull: 0, flare: 0, spread: 0, pod: 0, light: [0, 0] });

export interface FlowerView {
	readonly meshes: readonly Mesh[];
	frame(
		flowers: Flowers | undefined,
		pull: { readonly patch: number; readonly heldMs: number } | undefined,
		clock: number,
		eye: Vec3
	): void;
	dispose(): void;
}

export const createFlowerView: (
	scene: Scene,
	at: readonly Patch[],
	look: CityLook,
	lowPower: boolean
) => FlowerView | null = () => null;
