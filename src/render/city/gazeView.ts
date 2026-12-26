// The red light of an Invid's eye as it looks for you (#2913). A stub: its test comes first.
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';

export interface GazeView {
	frame(gaze: { readonly from: Vec3; readonly to: Vec3 } | null): void;
	dispose(): void;
}

export function createGazeView(_scene: Scene): GazeView {
	return { frame() {}, dispose() {} };
}
