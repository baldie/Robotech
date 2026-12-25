import type { Scene } from '@babylonjs/core/scene';
import type { Scout } from '../../core/earth/scout';

export interface ScoutView {
	/** The Scouts as they are `alpha` of the way through the step. */
	frame(scouts: readonly Scout[], alpha: number): void;
	dispose(): void;
}

/** Stub (#2895). */
export function createScoutView(scene: Scene): ScoutView {
	void scene;
	return { frame: () => {}, dispose: () => {} };
}
