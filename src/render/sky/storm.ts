/** The sandstorm drawn (#2899). Stub. */
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';

export interface StormView {
	readonly wall: Mesh | null;
	readonly veil: Mesh | null;
	frame(eye: { readonly x: number; readonly z: number }, dtMs: number): void;
}
export const createStormView = (_scene: Scene, _lowPower: boolean): StormView => ({
	wall: null,
	veil: null,
	frame() {}
});
