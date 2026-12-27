// Typed stubs (#3239): the tests come first. The birds drawn are the next commit's.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Flock, Perch } from '../../core/earth/birds';
import type { Vec3 } from '../../core/math';
import type { CityLook } from './looks';

export const BIRD_LOOK = { flock: 12, flockLow: 6 } as const;

export interface BirdView {
	readonly mesh: Mesh;
	frame(flocks: readonly Flock[] | undefined, clock: number, eye: Vec3): void;
	drawn(): readonly Vec3[];
	dispose(): void;
}

export const createBirdView = (
	scene: Scene,
	perches: readonly Perch[],
	look: CityLook,
	lowPower: boolean
): BirdView | null => (void [scene, perches, look, lowPower], null);
