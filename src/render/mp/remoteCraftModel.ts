import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

export interface RemoteCraftModel {
	readonly container: Promise<AssetContainer>;
	readonly warmed: Promise<void>;
	rest(): void;
}

export function loadRemoteCraft(
	_scene: Scene,
	_shade?: (meshes: readonly AbstractMesh[]) => void,
	_standIn?: (meshes: readonly AbstractMesh[], root: TransformNode) => () => void
): RemoteCraftModel {
	return { container: new Promise(() => {}), warmed: Promise.resolve(), rest() {} };
}
