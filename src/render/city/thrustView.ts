import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Mesh as M } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Scout } from '../../core/earth/scout';
import type { Vec3 } from '../../core/math';

export const BALL = { r: 0.45, light: { high: 8 } } as const;
export interface ThrustView {
	readonly meshes: readonly Mesh[];
	frame(scouts: readonly Scout[], alpha: number, eye: Vec3, floor: (p: Vec3) => number): void;
	lit(k: number): number;
	dispose(): void;
}
export function createThrustView(scene: Scene): ThrustView {
	const meshes = [new M('a', scene), new M('b', scene)];
	for (const m of meshes) m.setEnabled(false);
	return { meshes, frame() {}, lit: () => 0, dispose() {} };
}
