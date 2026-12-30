// Stub: tests first (#3414).
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

export interface LatePoses {
	hold(root: TransformNode, reach: number, pose: () => void): void;
	settle(root: TransformNode): void;
	dispose(): void;
}
export const reachOf = (meshes: readonly AbstractMesh[]): number => meshes.length * 0;
export function createLatePoses(scene: Scene): LatePoses {
	void scene;
	return { hold: (_root, _reach, pose) => pose(), settle: () => {}, dispose: () => {} };
}
