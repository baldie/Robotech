import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import type { Drive } from '../../core/drive';
import type { Vec3 } from '../../core/math';

export interface TyreMarks {
	readonly meshes: readonly Mesh[];
	/** How many lengths of it lie on the road. */
	readonly laid: number;
	frame(
		drive: Drive | null | undefined,
		rider: { readonly position: Vec3; readonly facing: number } | null
	): void;
	reset(): void;
	dispose(): void;
}

/** Stub (#3587). */
export function createTyreMarks(
	_scene: Scene,
	_layout: Pick<CityLayout, 'streets'>,
	_o: { lowPower: boolean }
): TyreMarks {
	return { meshes: [], laid: 0, frame: () => {}, reset: () => {}, dispose: () => {} };
}
