// The Earth town's street doors, drawn (#3366): a stub, nothing drawn yet.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import type { SwingDoor, TownDoor } from '../../core/earth/swingDoors';
import type { Vec3 } from '../../core/math';
import type { CityLook } from './looks';

export const SWING_DOOR_LOOK = { frame: { wide: 0.1 } } as const;

export const finishOf = (_layout: CityLayout, _town: TownDoor) => ({
	style: 'panel',
	wood: [0, 0, 0]
});

export function createSwingDoorView(
	scene: Scene,
	_layout: CityLayout,
	_at: readonly TownDoor[],
	_look: CityLook
) {
	const moving: Mesh[] = [];
	return {
		meshes: [new Mesh('Swing doors', scene)],
		moving,
		frame(_doors: readonly SwingDoor[] | undefined, _eye: Vec3) {},
		fell(_building: number) {},
		stand() {}
	};
}
