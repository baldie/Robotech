import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import type { Scout, ScoutWorld } from '../../core/earth/scout';

export const SEARCH_DEFINE = '#define SEARCH_EYE';

export interface SearchLight {
	/** This frame: the Scouts `alpha` through the step, the world they see by, and the house the pilot is in (-1: none). */
	frame(
		scouts: readonly Scout[],
		world: ScoutWorld | null | undefined,
		house: number,
		alpha: number
	): void;
	/** Hands it to a material made with `SEARCH_DEFINE`. */
	join(m: ShaderMaterial): void;
	/** How strong it is now, 0 with none out. */
	readonly strength: number;
	/** The rays it draws by (core/earth/peek `peekFan`) and which way their middle points. */
	readonly fan: { readonly data: Float32Array; readonly middle: number } | null;
	/** How much of it falls on (x, y, z), 0 or 1. */
	at(x: number, y: number, z: number): number;
	dispose(): void;
}

export function createSearchLight(_scene: Scene): SearchLight {
	return {
		frame() {},
		join() {},
		strength: 0,
		fan: null,
		at: () => 0,
		dispose() {}
	};
}
