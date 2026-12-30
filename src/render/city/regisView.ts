// The Regis's sign (#3916): stubs, for the tests that come first.
import type { Scene } from '@babylonjs/core/scene';

export const createRegisView = (scene: Scene) => ({
	frame: (..._: unknown[]): void => undefined,
	dispose: () => scene.blockMaterialDirtyMechanism
});
